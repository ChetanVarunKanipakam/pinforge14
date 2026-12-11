#include <stdint.h>
#include "lpc17xx.h"

/* SSP0 (SPI mode 0) talks to a W25Q32 flash: P0.15 SCK0 -> CLK, P0.17 MISO0 -> DO, P0.18 MOSI0 -> DI, P0.16 (plain GPIO) -> CS.
   The program reads the JEDEC ID, erases sector 0, programs a text into page 0 and reads it back. Rules of the real chip that this code follows:
   - CS stays low for the whole command and must go HIGH only after the last byte has left the shift register (BSY = 0);
   - Write Enable (06h) is a command of its own: CS pulse, then CS low again for the program / erase command;
   - the chip is BUSY after a program / erase: poll the status register (05h, bit 0) before the next command;
   - programming can only turn 1s into 0s: the sector is erased first (all bytes 0xFF).
   Each SSP frame is 8 bits, every byte sent also receives a byte; the received byte is only valid in the read phase. */
static volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void puth(uint32_t v, int n) { while (n--) putc_("0123456789ABCDEF"[(v >> (4 * n)) & 15]); }

#define CS_LOW()  (LPC_GPIO0->FIOCLR = 1u << 16)
#define CS_HIGH() (LPC_GPIO0->FIOSET = 1u << 16)
static uint8_t xfer(uint8_t b) { LPC_SSP0->DR = b; while (LPC_SSP0->SR & SSP_SR_BSY) ; return (uint8_t)LPC_SSP0->DR; }

static uint8_t status(void) { CS_LOW(); xfer(0x05); uint8_t s = xfer(0xFF); CS_HIGH(); return s; }
static void wait_ready(void) { while (status() & 1) ; }
static void write_enable(void) { CS_LOW(); xfer(0x06); CS_HIGH(); }
static void send_addr(uint32_t a) { xfer(a >> 16); xfer(a >> 8); xfer(a); }
static void sector_erase(uint32_t a) { write_enable(); CS_LOW(); xfer(0x20); send_addr(a); CS_HIGH(); wait_ready(); }
static void page_program(uint32_t a, const uint8_t *d, int n) { write_enable(); CS_LOW(); xfer(0x02); send_addr(a); while (n--) xfer(*d++); CS_HIGH(); wait_ready(); }
static void read_data(uint32_t a, uint8_t *d, int n) { CS_LOW(); xfer(0x03); send_addr(a); while (n--) *d++ = xfer(0xFF); CS_HIGH(); }

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6) | (2u << 30);      /* P0.2 TXD0, P0.3 RXD0, P0.15 SCK0 */
    LPC_PINCON->PINSEL1 |= (2u << 2) | (2u << 4);                   /* P0.17 MISO0, P0.18 MOSI0 */
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_GPIO0->FIODIR |= 1u << 16; CS_HIGH();
    LPC_SC->PCONP |= PCONP_PCSSP0;
    LPC_SSP0->CR0 = 7; LPC_SSP0->CPSR = 2; LPC_SSP0->CR1 = SSP_CR1_SSE;   /* 8-bit, mode 0, SCK = PCLK / 2 = 500 kHz */
    SysTick->LOAD = 4000 - 1; SysTick->CTRL = 7;

    CS_LOW(); xfer(0x9F); uint8_t m = xfer(0xFF), t = xfer(0xFF), c = xfer(0xFF); CS_HIGH();
    puts_("JEDEC ID: "); puth(m, 2); puth(t, 2); puth(c, 2); puts_("\r\n");

    uint32_t t0 = ms; sector_erase(0); uint32_t dt = ms - t0;          /* measure first: printing waits for the UART and ms keeps counting */
    puts_("sector erase took "); putc_('0' + dt / 100 % 10); putc_('0' + dt / 10 % 10); putc_('0' + dt % 10); puts_(" ms\r\n");
    static const uint8_t msg[] = "Hello from SPI flash!";
    page_program(0, msg, sizeof msg);
    uint8_t buf[32]; read_data(0, buf, sizeof msg);
    puts_("read back: "); puts_((const char *)buf); puts_("\r\n");
    page_program(0, (const uint8_t *)"J", 1);                       /* 'H' (0x48) AND 'J' (0x4A) = 0x48: bits can only be cleared */
    read_data(0, buf, 5); buf[5] = 0;
    puts_("after programming 'J' over 'H': "); puts_((const char *)buf); puts_("\r\n");
    for (;;) ;
}

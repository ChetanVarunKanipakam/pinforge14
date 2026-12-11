#include <stdint.h>
#include "lpc17xx.h"

/* SSP0 (SPI) reads a MCP3008 10-bit ADC: a potentiometer on CH0 and an LDR module on CH1, results on UART0 (9615 baud).
   Wiring: P0.15 SCK0 -> CLK, P0.18 MOSI0 -> DIN, P0.17 MISO0 <- DOUT, P0.16 (GPIO) -> CS. VDD and VREF on 3.3 V, AGND and DGND on GND.
   One conversion = CS low, three bytes {0x01, (8 | channel) << 4, 0x00}, CS high; the result is ((rx[1] & 3) << 8) | rx[2]: the mask matters, DOUT is not driven
   before the null bit and the MISO pull-up makes those bits 1. (SGL/DIFF = 0 would give a pseudo-differential pair, but its IN- must stay within 100 mV of ground: not usable with the LDR on CH1.) */
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }
static void delay(volatile uint32_t n) { while (n--); }

static uint8_t xfer(uint8_t b) {
    LPC_SSP0->DR = b;
    while (!(LPC_SSP0->SR & SSP_SR_RNE)) ;
    return (uint8_t)LPC_SSP0->DR;
}
static uint16_t mcp_read(uint8_t cfg) {            /* cfg = 8 | channel (single-ended) */
    LPC_GPIO0->FIOCLR = 1u << 16;
    xfer(0x01);                                    /* start bit */
    uint8_t hi = xfer(cfg << 4);                   /* SGL/DIFF, D2..D0; the answer starts at bit 1 (after the null bit) */
    uint8_t lo = xfer(0x00);
    LPC_GPIO0->FIOSET = 1u << 16;
    return ((uint16_t)(hi & 3) << 8) | lo;
}
static void show(const char *name, uint32_t code) {
    puts_(name); putu(code); puts_(" ("); putu(code * 3300 / 1024); puts_(" mV)   ");
}

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);  /* UART0 TXD0 / RXD0 */
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_PINCON->PINSEL0 |= 2u << 30;               /* P0.15 = SCK0  */
    LPC_PINCON->PINSEL1 |= (2u << 2) | (2u << 4);  /* P0.17 = MISO0, P0.18 = MOSI0 */
    LPC_GPIO0->FIODIR |= 1u << 16; LPC_GPIO0->FIOSET = 1u << 16;
    LPC_SC->PCONP |= PCONP_PCSSP0;
    LPC_SSP0->CR0 = 7;                             /* 8-bit frames, SPI mode 0 */
    LPC_SSP0->CPSR = 2;                            /* SCK = PCLK / 2 = 500 kHz (the part allows 1.35 MHz at 2.7 V) */
    LPC_SSP0->CR1 = SSP_CR1_SSE;
    puts_("MCP3008 on SSP0: pot on CH0, LDR on CH1\r\n");
    for (;;) {
        show("CH0 = ", mcp_read(8 | 0));
        show("CH1 = ", mcp_read(8 | 1));
        puts_("\r\n");
        delay(300000);
    }
}

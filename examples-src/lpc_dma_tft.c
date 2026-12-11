#include <stdint.h>
#include "lpc17xx.h"

/* GPDMA + SSP0: full-screen colour fills of the ST7735 TFT (128 x 160 x 2 bytes = 40960 bytes) streamed by DMA while the CPU is free (it counts loop turns and reports them over UART0).
   The SSP asks for data on request line 0 (SSP0 TX) while its TX FIFO has room (DMACR bit 1 = TXDMAE); the destination is the fixed address of SSP0DR (DI = 0), 8 bit transfers, bursts of 4 (the FIFO is 8 deep).
   One item moves at most 4095 transfers, so the 40960 bytes are 20 linked list items of 2048 bytes that all read the same one-colour buffer: the list does the repeating. Only the last item has I (terminal count).
   Wiring as in the TFT example: P0.15 SCK0 -> SCK, P0.18 MOSI0 -> MOSI, P0.16 -> CS, P0.4 -> DC, P0.5 -> RST, LED and VCC 3.3 V. Wait for SSP BSY = 0 before changing DC. */
static volatile uint32_t ms, tc_mask;
void SysTick_Handler(void) { ms++; }
void DMA_IRQHandler(void) { uint32_t t = LPC_GPDMA->DMACIntTCStat; LPC_GPDMA->DMACIntTCClear = t; tc_mask |= t; }
static void wait(uint32_t t) { uint32_t e = ms + t; while (ms < e) ; }
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }
#define DC (1u << 4)
#define RST (1u << 5)
#define CS (1u << 16)
static void flush(void) { while (LPC_SSP0->SR & SSP_SR_BSY) ; while (LPC_SSP0->SR & SSP_SR_RNE) (void)LPC_SSP0->DR; }
static void tx(uint8_t b) { while (!(LPC_SSP0->SR & SSP_SR_TNF)) ; LPC_SSP0->DR = b; while (LPC_SSP0->SR & SSP_SR_RNE) (void)LPC_SSP0->DR; }
static void cmd(uint8_t c) { flush(); LPC_GPIO0->FIOCLR = DC; tx(c); flush(); LPC_GPIO0->FIOSET = DC; }
static void tx16(uint16_t v) { tx(v >> 8); tx(v & 255); }

#define ITEMS 20
#define ITEM_BYTES 2048
static uint8_t one[ITEM_BYTES];                                /* 1024 pixels of one colour */
static DMA_LLI_Type list[ITEMS - 1] __attribute__((aligned(16)));
#define CTL(last) (DMA_CTRL_SIZE(ITEM_BYTES) | DMA_CTRL_SBSIZE(DMA_BURST_4) | DMA_CTRL_DBSIZE(DMA_BURST_4) | DMA_CTRL_SWIDTH(DMA_WIDTH_8) | DMA_CTRL_DWIDTH(DMA_WIDTH_8) | DMA_CTRL_SI | ((last) ? DMA_CTRL_I : 0))

static uint32_t dma_fill(uint16_t color) {                     /* returns the number of CPU loop turns while the DMA was working */
    for (int i = 0; i < ITEM_BYTES; i += 2) { one[i] = color >> 8; one[i + 1] = color & 255; }
    cmd(0x2A); tx16(0); tx16(127); cmd(0x2B); tx16(0); tx16(159); cmd(0x2C);   /* the whole screen, then pixel data with DC high */
    for (int k = 0; k < ITEMS - 1; k++) {
        list[k].SrcAddr = (uint32_t)one; list[k].DestAddr = (uint32_t)&LPC_SSP0->DR;
        list[k].LLI = (k < ITEMS - 2) ? (uint32_t)&list[k + 1] : 0; list[k].Control = CTL(k == ITEMS - 2);
    }
    tc_mask = 0;
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)one;
    LPC_GPDMACH0->DMACCDestAddr = (uint32_t)&LPC_SSP0->DR;
    LPC_GPDMACH0->DMACCLLI = (uint32_t)&list[0];
    LPC_GPDMACH0->DMACCControl = CTL(0);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_SSP0_TX) | DMA_CFG_FLOW(DMA_FLOW_M2P) | DMA_CFG_ITC;
    uint32_t spins = 0;
    while (!(tc_mask & 1)) spins++;                            /* the CPU is free */
    flush();                                                   /* the last bytes are still in the SSP FIFO */
    return spins;
}

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_PINCON->PINSEL0 |= 2u << 30; LPC_PINCON->PINSEL1 |= 2u << 4;
    LPC_GPIO0->FIODIR |= DC | RST | CS; LPC_GPIO0->FIOSET = DC | RST | CS;
    LPC_SC->PCONP |= PCONP_PCSSP0 | PCONP_PCGPDMA;
    LPC_SC->PCLKSEL1 = (LPC_SC->PCLKSEL1 & ~(3u << 10)) | (1u << 10);
    LPC_SSP0->CR0 = 7; LPC_SSP0->CPSR = 2; LPC_SSP0->CR1 = SSP_CR1_SSE;
    LPC_SSP0->DMACR = 2;                                       /* TXDMAE: the SSP makes TX requests */
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;
    NVIC_EnableIRQ(DMA_IRQn);
    SysTick->LOAD = 4000 - 1; SysTick->CTRL = 7;

    LPC_GPIO0->FIOCLR = RST; wait(20); LPC_GPIO0->FIOSET = RST; wait(150);
    LPC_GPIO0->FIOCLR = CS;
    cmd(0x01); wait(150); cmd(0x11); wait(150); cmd(0x3A); tx(0x05); cmd(0x36); tx(0x00); cmd(0x29); wait(100);
    puts_("ST7735 on, filling the screen by DMA\r\n");

    static const uint16_t colors[5] = {0xF800, 0x07E0, 0x001F, 0xFFFF, 0x0000};
    static const char *names[5] = {"red", "green", "blue", "white", "black"};
    for (int n = 0;; n = (n + 1) % 5) {
        uint32_t t0 = ms, spins = dma_fill(colors[n]);
        puts_(names[n]); puts_(": 40960 bytes by DMA in "); putu(ms - t0); puts_(" ms, CPU free loop turns "); putu(spins); puts_("\r\n");
        wait(700);
    }
}

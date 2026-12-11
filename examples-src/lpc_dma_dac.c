#include <stdint.h>
#include "lpc17xx.h"

/* GPDMA + DAC: a sine wave with no CPU involvement. A table of 32 samples (10 bit value in DACR bits 15:6) is moved to DACR by one channel on request line 7 (DAC); the DAC asks every time its time-out counter
   reaches 0: DACCNTVAL = 30 PCLK_DAC cycles (PCLK_DAC = 1 MHz) -> a sample rate of about 33 kHz -> a sine of about 1 kHz (whether the counter takes DACCNTVAL or DACCNTVAL + 1 clocks is one of the hardware answers still to be collected). DACCTRL: CNT_ENA (counter), DMA_ENA (requests), DBLBUF_ENA (the written value only reaches the output
   at the next time-out: no timing jitter from the DMA latency). A list item that points at itself restarts the table. P0.26 = AOUT (PINSEL1 bits 21:20 = 10, PINMODE neither pull).
   Wiring: an oscilloscope CH1 on P0.26 shows the sine, and P0.26 is also wired to P0.23 (AD0.0) so the ADC can read the DAC. UART0 prints min and max of 200 ADC readings. */
#define N 32
static uint32_t table[N];
static DMA_LLI_Type again __attribute__((aligned(16)));
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }
static const int16_t sine[N] = {512,611,707,796,873,938,985,1013,1023,1013,985,938,873,796,707,611,512,413,317,228,151,86,39,11,1,11,39,86,151,228,317,413};   /* 512 + 511 sin(2 pi n / 32) */

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    for (int i = 0; i < N; i++) table[i] = (uint32_t)sine[i] << 6;
    LPC_PINCON->PINSEL1 = (LPC_PINCON->PINSEL1 & ~(3u << 20)) | (2u << 20);        /* P0.26 = AOUT */
    LPC_PINCON->PINMODE1 = (LPC_PINCON->PINMODE1 & ~(3u << 20)) | (2u << 20);
    LPC_SC->PCONP |= PCONP_PCGPDMA | PCONP_PCADC;
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;

    uint32_t ctl = DMA_CTRL_SIZE(N) | DMA_CTRL_SBSIZE(DMA_BURST_1) | DMA_CTRL_DBSIZE(DMA_BURST_1) | DMA_CTRL_SWIDTH(DMA_WIDTH_32) | DMA_CTRL_DWIDTH(DMA_WIDTH_32) | DMA_CTRL_SI;
    again.SrcAddr = (uint32_t)table; again.DestAddr = (uint32_t)&LPC_DAC->DACR; again.LLI = (uint32_t)&again; again.Control = ctl;
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)table;
    LPC_GPDMACH0->DMACCDestAddr = (uint32_t)&LPC_DAC->DACR;
    LPC_GPDMACH0->DMACCLLI = (uint32_t)&again;
    LPC_GPDMACH0->DMACCControl = ctl;
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_DAC) | DMA_CFG_FLOW(DMA_FLOW_M2P);
    LPC_DAC->DACCNTVAL = 30;
    LPC_DAC->DACCTRL = DAC_DMA_ENA | DAC_CNT_ENA | DAC_DBLBUF_ENA;

    /* read the DAC back with the ADC (AD0.0 on P0.23, wired to AOUT) */
    LPC_PINCON->PINSEL1 = (LPC_PINCON->PINSEL1 & ~(3u << 14)) | (1u << 14);
    LPC_PINCON->PINMODE1 = (LPC_PINCON->PINMODE1 & ~(3u << 14)) | (2u << 14);
    LPC_ADC->ADCR = (1u << 0) | (3u << 8) | ADCR_PDN;
    uint32_t mn = 4095, mx = 0;
    for (int i = 0; i < 200; i++) {
        LPC_ADC->ADCR |= ADCR_START_NOW;
        uint32_t v; do { v = LPC_ADC->ADGDR; } while (!(v & ADGDR_DONE));
        LPC_ADC->ADCR &= ~(7u << 24);
        v = (v >> 4) & 0xFFF; if (v < mn) mn = v; if (v > mx) mx = v;
    }
    puts_("DAC sine by DMA, ADC min "); putu(mn); puts_(" max "); putu(mx); puts_(" of 4095 (full swing is about 4 .. 4090)\r\n");
    for (;;) __asm volatile ("wfi");
}

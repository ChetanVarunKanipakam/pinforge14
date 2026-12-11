#include <stdint.h>
#include "lpc17xx.h"

/* GPDMA with the ADC: 64 conversions of a potentiometer (P1.31 = AD0.5) are collected in memory without the CPU, then min / max / mean are printed. Line 4 (ADC) makes a DMA request while the ADC
   interrupt flag is set. For DMA: clear AD0INTEN.ADGINTEN (bit 8, set at reset) and enable the DONE flag of the one channel in use, otherwise reading a channel register does not clear the flag and the same
   value would be transferred again and again. The ADC runs in BURST mode (back-to-back conversions); each AD0DR5 read by the DMA clears DONE and so the request. Result word: DONE | OVERRUN | RESULT [15:4]. */
static volatile uint32_t tc_mask;
void DMA_IRQHandler(void) { uint32_t t = LPC_GPDMA->DMACIntTCStat; LPC_GPDMA->DMACIntTCClear = t; tc_mask |= t; }
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }
#define N 64
static uint32_t samples[N];

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_SC->PCONP |= PCONP_PCADC | PCONP_PCGPDMA;
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;
    NVIC_EnableIRQ(DMA_IRQn);
    LPC_PINCON->PINSEL3 |= 3u << 30;                                 /* P1.31 = AD0.5 */
    LPC_PINCON->PINMODE3 = (LPC_PINCON->PINMODE3 & ~(3u << 30)) | (2u << 30);
    LPC_ADC->ADINTEN = 1u << 5;                                      /* only channel 5 DONE raises the interrupt flag / DMA request (ADGINTEN = 0) */

    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)&LPC_ADC->ADDR5;          /* fixed address: SI = 0 */
    LPC_GPDMACH0->DMACCDestAddr = (uint32_t)samples;
    LPC_GPDMACH0->DMACCLLI = 0;
    LPC_GPDMACH0->DMACCControl = DMA_CTRL_SIZE(N) | DMA_CTRL_SBSIZE(DMA_BURST_1) | DMA_CTRL_DBSIZE(DMA_BURST_1) | DMA_CTRL_SWIDTH(DMA_WIDTH_32) | DMA_CTRL_DWIDTH(DMA_WIDTH_32) | DMA_CTRL_DI | DMA_CTRL_I;
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_SRCPER(DMA_REQ_ADC) | DMA_CFG_FLOW(DMA_FLOW_P2M) | DMA_CFG_ITC;
    LPC_ADC->ADCR = (1u << 5) | (3u << 8) | ADCR_BURST | ADCR_PDN;   /* channel 5, CLKDIV = 3 (250 kHz), burst: convert continuously */

    while (!(tc_mask & 1)) ;
    LPC_ADC->ADCR &= ~ADCR_BURST;                                    /* stop converting */
    uint32_t mn = 4095, mx = 0, sum = 0;
    for (int i = 0; i < N; i++) { uint32_t v = (samples[i] >> 4) & 0xFFF; if (v < mn) mn = v; if (v > mx) mx = v; sum += v; }
    puts_("ADC 64 samples by DMA: min "); putu(mn); puts_(" max "); putu(mx); puts_(" mean "); putu(sum / N); puts_("  ("); putu(sum / N * 3300 / 4095); puts_(" mV)\r\n");
    for (;;) ;
}

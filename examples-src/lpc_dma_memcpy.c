#include <stdint.h>
#include "lpc17xx.h"

/* GPDMA, memory to memory: copy 1 KB with DMA and with the CPU, compare the time, then fill a buffer with a constant (SI = 0) and provoke a bus error. UART0 (9615 baud) shows the results.
   Steps for any DMA transfer: power the controller (PCONP bit 29), enable it (DMACConfig.E), enable its interrupt in the NVIC, program SrcAddr / DestAddr / LLI / Control, then set Config.E of the channel.
   Control: TransferSize (number of source transfers), burst sizes, widths, SI / DI (address increment) and I (terminal count interrupt). Config: E, the terminal count mask ITC, the error mask IE.
   Timer0 counts microseconds (PCLK = 1 MHz). */
static volatile uint32_t tc_mask, err_mask;                    /* bit n = channel n finished / failed */
void DMA_IRQHandler(void) {                                      /* one interrupt for all eight channels: handle and clear every flag that is set */
    uint32_t tc = LPC_GPDMA->DMACIntTCStat, err = LPC_GPDMA->DMACIntErrStat;
    LPC_GPDMA->DMACIntTCClear = tc;
    LPC_GPDMA->DMACIntErrClr = err;
    tc_mask |= tc; err_mask |= err;
}
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }

#define N 256
static uint32_t src[N], dst[N], fillbuf[N];
static volatile uint32_t dst2[N];

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_TIM0->TCR = 1;                                          /* free running microsecond counter */
    for (int i = 0; i < N; i++) src[i] = 0x9E3779B1u * (i + 1);

    LPC_SC->PCONP |= PCONP_PCGPDMA;                             /* the controller is powered off after reset */
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;                       /* enable the controller */
    NVIC_EnableIRQ(DMA_IRQn);
    puts_("GPDMA memory to memory\r\n");

    /* 1. DMA copy: 256 words, bursts of 16, both addresses increment, interrupt at the end */
    uint32_t t0 = LPC_TIM0->TC;
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)src;
    LPC_GPDMACH0->DMACCDestAddr = (uint32_t)dst;
    LPC_GPDMACH0->DMACCLLI = 0;
    LPC_GPDMACH0->DMACCControl = DMA_CTRL_SIZE(N) | DMA_CTRL_SBSIZE(DMA_BURST_16) | DMA_CTRL_DBSIZE(DMA_BURST_16) |
                                 DMA_CTRL_SWIDTH(DMA_WIDTH_32) | DMA_CTRL_DWIDTH(DMA_WIDTH_32) | DMA_CTRL_SI | DMA_CTRL_DI | DMA_CTRL_I;
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_FLOW(DMA_FLOW_M2M) | DMA_CFG_ITC | DMA_CFG_IE;
    while (!(tc_mask & 1)) ;                                    /* the CPU could do something else here */
    uint32_t t_dma = LPC_TIM0->TC - t0;

    /* 2. the same copy by the CPU */
    t0 = LPC_TIM0->TC;
    for (volatile uint32_t *d = dst2, *s = src; d < dst2 + N; ) *d++ = *s++;   /* volatile: the compiler must not drop the loop */
    uint32_t t_cpu = LPC_TIM0->TC - t0;

    int ok = 1; for (int i = 0; i < N; i++) if (dst[i] != src[i] || dst2[i] != src[i]) ok = 0;
    puts_("copy 1024 bytes: DMA "); putu(t_dma); puts_(" us, CPU "); putu(t_cpu); puts_(" us, data "); puts_(ok ? "identical\r\n" : "DIFFERENT\r\n");

    /* 3. fill: SI = 0 repeats one source word, DI = 1 walks through the destination (a hardware memset) */
    static const uint32_t pattern = 0xA5A5A5A5u;
    LPC_GPDMACH1->DMACCSrcAddr = (uint32_t)&pattern;
    LPC_GPDMACH1->DMACCDestAddr = (uint32_t)fillbuf;
    LPC_GPDMACH1->DMACCLLI = 0;
    LPC_GPDMACH1->DMACCControl = DMA_CTRL_SIZE(N) | DMA_CTRL_SBSIZE(DMA_BURST_8) | DMA_CTRL_DBSIZE(DMA_BURST_8) |
                                 DMA_CTRL_SWIDTH(DMA_WIDTH_32) | DMA_CTRL_DWIDTH(DMA_WIDTH_32) | DMA_CTRL_DI | DMA_CTRL_I;
    LPC_GPDMACH1->DMACCConfig = DMA_CFG_E | DMA_CFG_FLOW(DMA_FLOW_M2M) | DMA_CFG_ITC | DMA_CFG_IE;
    while (!(tc_mask & 2)) ;
    ok = 1; for (int i = 0; i < N; i++) if (fillbuf[i] != pattern) ok = 0;
    puts_("fill 1024 bytes with 0xA5A5A5A5: "); puts_(ok ? "ok\r\n" : "WRONG\r\n");

    /* 4. a DMA master gets an error response from an address that nothing answers: the channel stops and the error interrupt fires (the CPU is not hurt) */
    LPC_GPDMACH2->DMACCSrcAddr = (uint32_t)src;
    LPC_GPDMACH2->DMACCDestAddr = 0x60000000u;
    LPC_GPDMACH2->DMACCLLI = 0;
    LPC_GPDMACH2->DMACCControl = DMA_CTRL_SIZE(4) | DMA_CTRL_SWIDTH(DMA_WIDTH_32) | DMA_CTRL_DWIDTH(DMA_WIDTH_32) | DMA_CTRL_SI | DMA_CTRL_DI;
    LPC_GPDMACH2->DMACCConfig = DMA_CFG_E | DMA_CFG_IE;
    while (!(err_mask & 4)) ;
    puts_("copy to 0x60000000: bus error flagged, channel "); puts_((LPC_GPDMA->DMACEnbldChns & 4) ? "still enabled\r\n" : "disabled\r\n");
    for (;;) ;
}

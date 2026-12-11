#include <stdint.h>
#include "lpc17xx.h"

/* GPDMA with UART0 in both directions. TX: memory -> THR on request line 8 (UART0 TX), RX: RBR -> memory on line 9 (UART0 RX). The UART makes DMA requests when its FIFO is enabled AND UnFCR bit 3 (DMA mode) is set;
   DMAREQSEL bit 0 = 0 (reset value) keeps lines 8-15 on the UART (1 = timer match). A peripheral data register is a fixed address: SI / DI = 0 on that side.
   The program sends a banner by DMA while the CPU counts how many loop turns it gets meanwhile, then waits for 8 typed characters (DMA receive, interrupt at the end) and echoes them back by DMA. */
static volatile uint32_t tc_mask;
void DMA_IRQHandler(void) { uint32_t t = LPC_GPDMA->DMACIntTCStat; LPC_GPDMA->DMACIntTCClear = t; tc_mask |= t; }

static void dma_tx(const char *s, uint32_t n) {
    tc_mask &= ~1u;
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)s;
    LPC_GPDMACH0->DMACCDestAddr = (uint32_t)&LPC_UART0->THR;
    LPC_GPDMACH0->DMACCLLI = 0;
    LPC_GPDMACH0->DMACCControl = DMA_CTRL_SIZE(n) | DMA_CTRL_SBSIZE(DMA_BURST_1) | DMA_CTRL_DBSIZE(DMA_BURST_1) | DMA_CTRL_SWIDTH(DMA_WIDTH_8) | DMA_CTRL_DWIDTH(DMA_WIDTH_8) | DMA_CTRL_SI | DMA_CTRL_I;
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_UART0_TX) | DMA_CFG_FLOW(DMA_FLOW_M2P) | DMA_CFG_ITC;
}
static void dma_rx(char *d, uint32_t n) {
    tc_mask &= ~2u;
    LPC_GPDMACH1->DMACCSrcAddr = (uint32_t)&LPC_UART0->RBR;
    LPC_GPDMACH1->DMACCDestAddr = (uint32_t)d;
    LPC_GPDMACH1->DMACCLLI = 0;
    LPC_GPDMACH1->DMACCControl = DMA_CTRL_SIZE(n) | DMA_CTRL_SBSIZE(DMA_BURST_1) | DMA_CTRL_DBSIZE(DMA_BURST_1) | DMA_CTRL_SWIDTH(DMA_WIDTH_8) | DMA_CTRL_DWIDTH(DMA_WIDTH_8) | DMA_CTRL_DI | DMA_CTRL_I;
    LPC_GPDMACH1->DMACCConfig = DMA_CFG_E | DMA_CFG_SRCPER(DMA_REQ_UART0_RX) | DMA_CFG_FLOW(DMA_FLOW_P2M) | DMA_CFG_ITC;
}
static const char banner[] = "UART0 by DMA: this text is sent without the CPU.\r\nType 8 characters: ";
static char typed[8];
static char reply[] = "\r\nyou typed: ........\r\n";

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);                  /* TXD0 / RXD0 */
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3;
    LPC_UART0->FCR = 0x07 | 0x08;                                  /* FIFO enable + clear both FIFOs + DMA mode (bit 3) */
    LPC_SC->PCONP |= PCONP_PCGPDMA;
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;
    NVIC_EnableIRQ(DMA_IRQn);

    dma_rx(typed, 8);                                              /* start listening first so that no character is missed */
    uint32_t spins = 0;
    dma_tx(banner, sizeof banner - 1);
    while (!(tc_mask & 1)) spins++;                                /* the CPU is free while the DMA feeds the UART */
    while (!(tc_mask & 2)) ;                                       /* wait for 8 received characters */
    for (int i = 0; i < 8; i++) reply[13 + i] = typed[i];
    dma_tx(reply, sizeof reply - 1);
    while (!(tc_mask & 1)) ;
    char msg[] = "CPU loop turns while the banner was sent: ......\r\n";
    uint32_t v = spins; for (int i = 5; i >= 0; i--) { msg[42 + i] = '0' + v % 10; v /= 10; }
    dma_tx(msg, sizeof msg - 1);
    while (!(tc_mask & 1)) ;
    for (;;) ;
}

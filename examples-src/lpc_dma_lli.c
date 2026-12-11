#include <stdint.h>
#include "lpc17xx.h"

/* GPDMA scatter / gather with a linked list: a frame is put together from three separate pieces (header, payload, trailer) by ONE channel without the CPU touching the data.
   The first piece is programmed into the channel registers; every further piece is a 4 word list item in RAM {SrcAddr, DestAddr, LLI, Control} (word aligned) that the controller loads by itself when TransferSize
   reaches 0. LLI = 0 in the last item ends the chain. Every item has Control.I, so the interrupt fires once per item (the handler counts them). UART0 prints the result. */
static volatile uint32_t items;
void DMA_IRQHandler(void) {
    uint32_t tc = LPC_GPDMA->DMACIntTCStat;
    LPC_GPDMA->DMACIntTCClear = tc;
    if (tc & 1) items++;
}
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void puthex(uint8_t v) { const char *h = "0123456789ABCDEF"; putc_(h[v >> 4]); putc_(h[v & 15]); }

static const uint8_t header[4]  = {0x5A, 0xA5, 0x01, 0x12};
static const uint8_t payload[12] = {'H','E','L','L','O',',',' ','D','M','A','!','!'};
static const uint8_t trailer[2] = {0x0D, 0x0A};
static uint8_t frame[18];
static DMA_LLI_Type list[2] __attribute__((aligned(16)));

#define BYTES(n) (DMA_CTRL_SIZE(n) | DMA_CTRL_SBSIZE(DMA_BURST_1) | DMA_CTRL_DBSIZE(DMA_BURST_1) | DMA_CTRL_SWIDTH(DMA_WIDTH_8) | DMA_CTRL_DWIDTH(DMA_WIDTH_8) | DMA_CTRL_SI | DMA_CTRL_DI | DMA_CTRL_I)

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_SC->PCONP |= PCONP_PCGPDMA;
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;
    NVIC_EnableIRQ(DMA_IRQn);

    list[0].SrcAddr = (uint32_t)payload; list[0].DestAddr = (uint32_t)frame + 4;  list[0].LLI = (uint32_t)&list[1]; list[0].Control = BYTES(12);
    list[1].SrcAddr = (uint32_t)trailer; list[1].DestAddr = (uint32_t)frame + 16; list[1].LLI = 0;                 list[1].Control = BYTES(2);

    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)header;                /* piece 1: from the registers */
    LPC_GPDMACH0->DMACCDestAddr = (uint32_t)frame;
    LPC_GPDMACH0->DMACCLLI = (uint32_t)&list[0];                  /* then pieces 2 and 3 from the list */
    LPC_GPDMACH0->DMACCControl = BYTES(4);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_FLOW(DMA_FLOW_M2M) | DMA_CFG_ITC;
    while (LPC_GPDMA->DMACEnbldChns & 1) ;                        /* the channel disables itself after the last item */

    puts_("GPDMA linked list: 3 items gathered into one frame\r\n");
    for (int i = 0; i < 18; i++) { puthex(frame[i]); putc_(i == 3 || i == 15 ? '|' : ' '); }
    puts_("\r\nitems completed (interrupts): "); putc_('0' + items); puts_("\r\n");
    for (;;) ;
}

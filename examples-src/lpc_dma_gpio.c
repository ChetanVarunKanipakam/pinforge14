#include <stdint.h>
#include "lpc17xx.h"

/* GPDMA as a pattern generator: Timer0 match 0 paces the controller (request line 8 with DMAREQSEL bit 0 = 1: timer match instead of UART), and every request makes the DMA write the next word of a
   table to FIO2PIN, so the LEDs on P2.0 - P2.9 sweep back and forth with NO CPU involvement (the CPU only sleeps). A list item that points at itself restarts the table when it ends: the transfer never finishes.
   FIOMASK keeps the other port 2 pins out of the write. Step time: MR0 + 1 microseconds (PCLK = 1 MHz) = 60 ms. */
#define STEPS 18
static uint32_t pattern[STEPS];
static DMA_LLI_Type again __attribute__((aligned(16)));
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    for (int i = 0; i < 10; i++) pattern[i] = 1u << i;               /* left to right ... */
    for (int i = 1; i < 9; i++) pattern[9 + i] = 1u << (9 - i);      /* ... and back */
    LPC_GPIO2->FIODIR |= 0x3FF;
    LPC_GPIO2->FIOMASK = ~0x3FFu;                                    /* only P2.0 - P2.9 are written */

    LPC_SC->PCONP |= PCONP_PCGPDMA;
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;
    LPC_SC->DMAREQSEL |= 1u << 0;                                    /* line 8 = Timer0 MAT0.0 instead of UART0 TX */
    LPC_TIM0->PR = 0; LPC_TIM0->MR0 = 59999; LPC_TIM0->MCR = 2;      /* match every 60 ms, reset the counter on the match */

    uint32_t ctl = DMA_CTRL_SIZE(STEPS) | DMA_CTRL_SBSIZE(DMA_BURST_1) | DMA_CTRL_DBSIZE(DMA_BURST_1) | DMA_CTRL_SWIDTH(DMA_WIDTH_32) | DMA_CTRL_DWIDTH(DMA_WIDTH_32) | DMA_CTRL_SI;
    again.SrcAddr = (uint32_t)pattern; again.DestAddr = (uint32_t)&LPC_GPIO2->FIOPIN; again.LLI = (uint32_t)&again; again.Control = ctl;   /* the item reloads itself: endless */
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)pattern;
    LPC_GPDMACH0->DMACCDestAddr = (uint32_t)&LPC_GPIO2->FIOPIN;
    LPC_GPDMACH0->DMACCLLI = (uint32_t)&again;
    LPC_GPDMACH0->DMACCControl = ctl;
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_MAT0_0) | DMA_CFG_FLOW(DMA_FLOW_M2P);
    LPC_TIM0->TCR = 1;                                               /* start the timer: from now on the DMA moves the pattern */
    puts_("DMA paced by Timer0 match 0 drives P2.0 - P2.9; the CPU only sleeps\r\n");
    for (;;) __asm volatile ("wfi");
}

#include <stdint.h>
#include "lpc17xx.h"

/* Signals for the oscilloscope on the LPC1768 board (CCLK = 4 MHz, PCLK = 1 MHz):
     P2.0  Timer0 match interrupt every 500 us: 1 kHz square wave
     P2.1  Timer1 match interrupt every 150 us: 3.33 kHz square wave
     P0.2  UART0 TXD: the character 'U' forever at 9615 baud (104 us per bit)
   Wire the probes to these pins and the scope GND to the board GND. */
static volatile int l0, l1;
void TIMER0_IRQHandler(void) { LPC_TIM0->IR = 1; l0 = !l0; if (l0) LPC_GPIO2->FIOSET = 1u << 0; else LPC_GPIO2->FIOCLR = 1u << 0; }
void TIMER1_IRQHandler(void) { LPC_TIM1->IR = 1; l1 = !l1; if (l1) LPC_GPIO2->FIOSET = 1u << 1; else LPC_GPIO2->FIOCLR = 1u << 1; }

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_GPIO2->FIODIR |= 3u;
    LPC_TIM0->PR = 0; LPC_TIM0->MR0 = 499; LPC_TIM0->MCR = 3; LPC_TIM0->TCR = 1;
    LPC_TIM1->PR = 0; LPC_TIM1->MR0 = 149; LPC_TIM1->MCR = 3; LPC_TIM1->TCR = 1;
    NVIC_EnableIRQ(TIMER0_IRQn); NVIC_EnableIRQ(TIMER1_IRQn);
    for (;;) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = 'U'; }
}

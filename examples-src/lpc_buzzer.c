#include <stdint.h>
#include "lpc17xx.h"

/* Buzzer on a timer match output of the LPC1768 board: Timer2 toggles MAT2.0 (P0.6) on every MR0 match, so the pin makes a square wave
   of f = 1 MHz / (2 x (MR0 + 1)). Timer3 times the notes (300 ms each). CCLK = 4 MHz, PCLK = 1 MHz.
   A lower MR0 only works if the counter is restarted first: a counter that is already past the new MR0 would have to wrap around 2^32. */
static const uint16_t note[] = { 262, 294, 330, 349, 392, 440, 494, 523 };   /* C4 ... C5 */

int main(void) {
    LPC_SC->PCONP |= (1u << 22) | (1u << 23);     /* Timer2 and Timer3 are powered off at reset (Timer0, Timer1 and PWM1 are on) */
    LPC_PINCON->PINSEL0 = 3u << 12;                /* P0.6 = MAT2.0 */
    LPC_TIM2->PR = 0;
    LPC_TIM2->MCR = 2;                             /* reset the counter on MR0 */
    LPC_TIM2->EMR = 3u << 4;                       /* EMC0 = 3: toggle MAT2.0 on a match of MR0 */
    LPC_TIM3->PR = 0;
    LPC_TIM3->MR0 = 299999;                        /* 300 ms */
    LPC_TIM3->MCR = 3;
    LPC_TIM3->TCR = 1;
    for (;;) {
        for (int i = 0; i < 8; i++) {
            LPC_TIM2->TCR = 2;                     /* restart the counter, then load the new half period */
            LPC_TIM2->MR0 = 500000u / note[i] - 1;
            LPC_TIM2->TCR = 1;
            LPC_TIM3->IR = 1;
            while (!(LPC_TIM3->IR & 1)) { }
        }
    }
}

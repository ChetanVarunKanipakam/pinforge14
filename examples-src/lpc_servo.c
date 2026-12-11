#include <stdint.h>
#include "lpc17xx.h"

/* Servo on PWM1.1 (P2.0) of the LPC1768 board: 50 Hz, the pulse sweeps from 1.0 ms to 2.0 ms and back (about 0 to 180 degrees).
   CCLK = 4 MHz, PCLK = CCLK / 4 = 1 MHz, so one PWM tick is 1 us:
     MR0 = 19999    period 20 ms
     MR1 = 1000 ... 2000    pulse width in us
   A new MR1 is only taken over at the end of a cycle, and only after LER bit 1 has been set (the match registers are shadowed).
   Wire: servo PWM to P2.0, servo V+ to the 5 V supply, servo GND to the board GND. */
int main(void) {
    LPC_PINCON->PINSEL4 = 1u << 0;                 /* P2.0 = PWM1.1 */
    LPC_PWM1->PR = 0;
    LPC_PWM1->MR0 = 19999;
    LPC_PWM1->MR1 = 1500;
    LPC_PWM1->MCR = 3;                             /* flag on MR0 and reset the counter on MR0 */
    LPC_PWM1->LER = 3;                             /* take over MR0 and MR1 */
    LPC_PWM1->PCR = 1u << 9;                       /* enable the PWM1.1 output */
    LPC_PWM1->TCR = 2;                             /* reset */
    LPC_PWM1->TCR = 9;                             /* counter enable + PWM mode */

    int pulse = 1000, step = 50;
    for (;;) {
        for (int n = 0; n < 3; n++) {              /* hold each position for three periods */
            while (!(LPC_PWM1->IR & 1)) { }
            LPC_PWM1->IR = 1;
        }
        pulse += step;
        if (pulse >= 2000 || pulse <= 1000) step = -step;
        LPC_PWM1->MR1 = pulse;
        LPC_PWM1->LER = 2;
    }
}

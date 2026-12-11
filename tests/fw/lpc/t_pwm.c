#include "lpc17xx.h"
volatile uint32_t res[8];
/* PWM1: 1 kHz at PCLK = CCLK/4 = 1 MHz. PWM1.1 (P2.0) 25 %, PWM1.2 (P2.1) match 0 -> stays low, PWM1.3 (P2.2) match above MR0 -> stays high,
   PWM1.5 (P2.4) double edge MR4 = 200 .. MR5 = 700, PWM1.6 (P2.5) MR6 = MR0. Timer1 MAT1.0 (P1.22) toggles on every MR0 match (1000 PCLK). */
static void wait_cycle(void){ while (!(LPC_PWM1->IR & 1)) { } LPC_PWM1->IR = 1; }
int main(void){
  LPC_PINCON->PINSEL4 = 0x115 | (1u << 10);  /* P2.0 P2.1 P2.2 P2.4 P2.5 = PWM1.1 .. PWM1.6 */
  LPC_PINCON->PINSEL3 = 3u << 12;            /* P1.22 = MAT1.0 */
  LPC_PWM1->PR = 0; LPC_PWM1->MR0 = 999; LPC_PWM1->MR1 = 250; LPC_PWM1->MR2 = 0; LPC_PWM1->MR3 = 1500; LPC_PWM1->MR4 = 200; LPC_PWM1->MR5 = 700; LPC_PWM1->MR6 = 999;
  LPC_PWM1->MCR = 3;                         /* interrupt flag + reset on MR0 */
  LPC_PWM1->LER = 0x7F;
  LPC_PWM1->PCR = (1u << 9) | (1u << 10) | (1u << 11) | (1u << 13) | (1u << 14) | (1u << 5);
  LPC_PWM1->TCR = 2; LPC_PWM1->TCR = 9;
  LPC_TIM1->MR0 = 999; LPC_TIM1->MCR = 2; LPC_TIM1->EMR = 3u << 4; LPC_TIM1->TCR = 1;
  for (int i = 0; i < 3; i++) wait_cycle();
  LPC_PWM1->MR1 = 500; res[0] = LPC_PWM1->MR1;            /* written without LER: reads back 500, the output still uses 250 */
  for (int i = 0; i < 2; i++) wait_cycle();
  res[1] = LPC_PWM1->MR1;
  LPC_PWM1->LER = 2;                                      /* now MR1 = 500 is taken over at the end of the cycle */
  for (int i = 0; i < 2; i++) wait_cycle();
  res[2] = LPC_PWM1->MR1;
  res[3] = 1;
  for (;;);
}

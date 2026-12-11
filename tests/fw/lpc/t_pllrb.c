#include "lpc17xx.h"
volatile uint32_t res[8];
/* PLL0STAT bits 24/25 read back PLL0CON right after the feed, before the PLL has locked (measured on a real LPC1768 board) */
int main(void){
  LPC_SC->CLKSRCSEL = 0; LPC_SC->PLL0CFG = 34;                 /* internal RC 4 MHz: Fcco = 280 MHz */
  LPC_SC->PLL0FEED = 0xAA; LPC_SC->PLL0FEED = 0x55;
  LPC_SC->PLL0CON = 3;                                          /* enable + connect in one feed */
  LPC_SC->PLL0FEED = 0xAA; LPC_SC->PLL0FEED = 0x55;
  res[0] = LPC_SC->PLL0STAT;                                    /* right away: not locked yet */
  res[1] = LPC_SC->CCLKCFG;
  res[2] = 1;
  for (;;);
}

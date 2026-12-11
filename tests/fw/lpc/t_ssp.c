#include "lpc17xx.h"
#include <stddef.h>
/* SSP loopback test: frames of different lengths through CR1.LBM, polled. -DSSP1 uses SSP1 instead of SSP0. */
volatile uint32_t res[24];
#ifdef SSP1
#define SSPn LPC_SSP1
#define PCSSP PCONP_PCSSP1
#else
#define SSPn LPC_SSP0
#define PCSSP PCONP_PCSSP0
#endif
_Static_assert(offsetof(LPC_SSP_TypeDef, CR1) == 0x04 && offsetof(LPC_SSP_TypeDef, DR) == 0x08 && offsetof(LPC_SSP_TypeDef, SR) == 0x0C &&
               offsetof(LPC_SSP_TypeDef, CPSR) == 0x10 && offsetof(LPC_SSP_TypeDef, IMSC) == 0x14 && offsetof(LPC_SSP_TypeDef, RIS) == 0x18 &&
               offsetof(LPC_SSP_TypeDef, MIS) == 0x1C && offsetof(LPC_SSP_TypeDef, ICR) == 0x20 && offsetof(LPC_SSP_TypeDef, DMACR) == 0x24, "SSP register offsets (UM10360 table 372)");
static uint32_t xfer(uint32_t w) { SSPn->DR = w; while (SSPn->SR & SSP_SR_BSY) ; return SSPn->DR; }
int main(void) {
  LPC_SC->PCONP |= PCSSP;
  res[0] = SSPn->SR; res[1] = SSPn->RIS; res[2] = SSPn->CR0 | SSPn->CR1 | SSPn->CPSR | SSPn->IMSC;
  SSPn->CR0 = 7; SSPn->CPSR = 8; SSPn->CR1 = SSP_CR1_LBM | SSP_CR1_SSE;
  res[3] = xfer(0x55); res[4] = xfer(0xA3); res[5] = xfer(0xFF);
  SSPn->CR1 = 0; SSPn->CR0 = 15; SSPn->CR1 = SSP_CR1_LBM | SSP_CR1_SSE;
  res[6] = xfer(0xBEEF);
  SSPn->CR1 = 0; SSPn->CR0 = 3; SSPn->CR1 = SSP_CR1_LBM | SSP_CR1_SSE;
  res[7] = xfer(0xFF); res[8] = xfer(0x5);
  /* four frames queued back to back, then read in order */
  SSPn->CR1 = 0; SSPn->CR0 = 7; SSPn->CR1 = SSP_CR1_LBM | SSP_CR1_SSE;
  SSPn->DR = 1; SSPn->DR = 2; SSPn->DR = 3; SSPn->DR = 4;
  while (SSPn->SR & SSP_SR_BSY) ;
  res[9] = SSPn->SR;
  res[10] = SSPn->DR; res[11] = SSPn->DR; res[12] = SSPn->DR; res[13] = SSPn->DR;
  res[14] = SSPn->SR;
  res[15] = 1;
  for (;;) ;
}

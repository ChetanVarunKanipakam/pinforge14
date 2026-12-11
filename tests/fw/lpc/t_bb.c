#include <stdint.h>
#include "lpc17xx.h"
/* Test firmware: talks to a chain of four MAX7219 (max7219m4) and, bit-banged only, to a 74HC595.
   default: bit-bang on P2.0 CLK, P2.1 DIN, P2.2 CS, 595 on P2.3 SER, P2.4 SRCLK, P2.5 RCLK.   -DSSP: SSP0 (P0.15 CLK, P0.18 DIN) with CS = P0.16 (GPIO), 16-bit frames. */
#ifdef SSP
#define CSL() (LPC_GPIO0->FIOCLR = 1u << 16)
#define CSH() (LPC_GPIO0->FIOSET = 1u << 16)
static void w16(uint16_t w) { LPC_SSP0->DR = w; while (LPC_SSP0->SR & SSP_SR_BSY) ; (void)LPC_SSP0->DR; }
#else
#define CSL() (LPC_GPIO2->FIOCLR = 1u << 2)
#define CSH() (LPC_GPIO2->FIOSET = 1u << 2)
static void w16(uint16_t w) {
    for (int i = 15; i >= 0; i--) {
        if ((w >> i) & 1) LPC_GPIO2->FIOSET = 1u << 1; else LPC_GPIO2->FIOCLR = 1u << 1;
        LPC_GPIO2->FIOSET = 1u << 0; LPC_GPIO2->FIOCLR = 1u << 0;
    }
}
#endif
/* one CS-low burst of four words: v[i] ends up in chip i (the first word travels to the last chip) */
static void chain(uint8_t reg, uint8_t a, uint8_t b, uint8_t c, uint8_t d) {
    CSL(); w16((reg << 8) | d); w16((reg << 8) | c); w16((reg << 8) | b); w16((reg << 8) | a); CSH();
}
int main(void) {
#ifdef SSP
    LPC_PINCON->PINSEL0 |= 2u << 30; LPC_PINCON->PINSEL1 |= 2u << 4;
    LPC_GPIO0->FIODIR |= 1u << 16; LPC_GPIO0->FIOSET = 1u << 16;
    LPC_SC->PCONP |= PCONP_PCSSP0;
    LPC_SSP0->CR0 = 15; LPC_SSP0->CPSR = 8; LPC_SSP0->CR1 = SSP_CR1_SSE;
#else
    LPC_GPIO2->FIODIR |= 0x3F;
    LPC_GPIO2->FIOSET = 1u << 2;
#endif
    chain(0x0C, 1, 1, 1, 1);                       /* leave shutdown on all four */
    chain(0x0B, 7, 7, 7, 7);
    chain(0x01, 0x11, 0x22, 0x33, 0x44);           /* digit 0 (row 0) of every chip differs */
    chain(0x0A, 15, 0, 5, 9);                      /* intensity per chip */
    CSL(); w16(0x0288); w16(0x0277); w16(0x0266); w16(0x0000); CSH();   /* chip0 gets a no-op: it keeps its state */
#ifndef SSP
    {   /* 74HC595: 0xA5 MSB first, then RCLK */
        uint8_t v = 0xA5;
        for (int i = 7; i >= 0; i--) {
            if ((v >> i) & 1) LPC_GPIO2->FIOSET = 1u << 3; else LPC_GPIO2->FIOCLR = 1u << 3;
            LPC_GPIO2->FIOSET = 1u << 4; LPC_GPIO2->FIOCLR = 1u << 4;
        }
        LPC_GPIO2->FIOSET = 1u << 5; LPC_GPIO2->FIOCLR = 1u << 5;
    }
#endif
    for (;;) ;
}

#include <stdint.h>
#include "lpc17xx.h"

/* SSP0 (SPI) drives a MAX7219 8-digit 7-segment module: a counter in tenths of a second (1234.5 style).
   Wiring: P0.15 SCK0 -> CLK, P0.18 MOSI0 -> DIN, P0.16 (plain GPIO) -> CS (= LOAD). VCC from the 5 V supply part, GND.
   One word = 16 bits: register address, then data. The chip only uses the word when CS goes high again. After power-up it is in SHUTDOWN (register 0x0C = 0). */
static volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }

static void mx(uint8_t reg, uint8_t val) {
    LPC_GPIO0->FIOCLR = 1u << 16;                  /* CS low: start of a word */
    LPC_SSP0->DR = ((uint32_t)reg << 8) | val;
    while (LPC_SSP0->SR & SSP_SR_BSY) ;            /* wait until all 16 bits are out */
    (void)LPC_SSP0->DR;                            /* keep the RX FIFO empty */
    LPC_GPIO0->FIOSET = 1u << 16;                  /* CS high: the chip latches the word now */
}
static void wait(uint32_t t) { uint32_t e = ms + t; while (ms < e) ; }

int main(void) {
    LPC_PINCON->PINSEL0 |= 2u << 30;               /* P0.15 = SCK0  */
    LPC_PINCON->PINSEL1 |= 2u << 4;                /* P0.18 = MOSI0 */
    LPC_GPIO0->FIODIR |= 1u << 16;                 /* P0.16 = CS (GPIO) */
    LPC_GPIO0->FIOSET = 1u << 16;                  /* CS idles high */
    LPC_SC->PCONP |= PCONP_PCSSP0;
    LPC_SSP0->CR0 = 15;                            /* 16-bit frames, SPI mode 0 */
    LPC_SSP0->CPSR = 8;                            /* SCK = PCLK / 8 = 125 kHz (PCLK = CCLK / 4 = 1 MHz) */
    LPC_SSP0->CR1 = SSP_CR1_SSE;                   /* master, enabled */
    SysTick->LOAD = 4000 - 1; SysTick->CTRL = 7;

    mx(0x0F, 1); wait(400); mx(0x0F, 0);           /* display test: every segment on for 0.4 s */
    mx(0x09, 0xFF);                                /* decode mode: BCD code B on all 8 digits */
    mx(0x0B, 7);                                   /* scan limit: show all 8 digits */
    mx(0x0A, 8);                                   /* intensity 8 of 15 */
    mx(0x0C, 1);                                   /* leave shutdown */

    uint32_t n = 0, next = 100;
    for (;;) {
        if (ms >= next) {
            next += 100;
            n++;
            uint32_t v = n, p = 1;                 /* p = 10^d */
            for (int d = 0; d < 8; d++) {
                uint8_t digit = (uint8_t)(v % 10);
                v /= 10;
                if (d >= 2 && n < p)
                    digit = 0x0F;                  /* blank leading zeros (code B 0xF), keep "0.n" */
                p *= 10;
                if (d == 1) digit |= 0x80;         /* decimal point after the units digit */
                mx(1 + d, digit);
            }
        }
    }
}

#include <stdint.h>
#include "lpc17xx.h"

/* SSP0 (SPI) drives four chained MAX7219 8x8 matrices (the usual FC-16 module, 32 x 8 LEDs) and scrolls "PINFORGE" from right to left.
   Wiring: P0.15 SCK0 -> CLK, P0.18 MOSI0 -> DIN, P0.16 (GPIO) -> CS (= LOAD), VCC from the 5 V supply part, GND.
   The chips are daisy-chained: DOUT of one chip feeds DIN of the next. A burst of four 16-bit words (CS low the whole time) shifts through all of them, and the chips only use what they hold when CS goes high:
   the FIRST word ends up in the FAR chip, the LAST word in the near chip. Register 0 is a no-op word for a chip that must keep its state.
   One word = register (digit 1-8 = row 0-7) and 8 bits of columns, bit 7 = the left-most LED of that matrix. */
static volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }
static void wait(uint32_t t) { uint32_t e = ms + t; while (ms < e) ; }
#define CS_LOW()  (LPC_GPIO0->FIOCLR = 1u << 16)
#define CS_HIGH() (LPC_GPIO0->FIOSET = 1u << 16)

static void word(uint16_t w) {
    while (!(LPC_SSP0->SR & SSP_SR_TNF)) ;
    LPC_SSP0->DR = w;
    while (LPC_SSP0->SR & SSP_SR_RNE) (void)LPC_SSP0->DR;
}
static void flush(void) { while (LPC_SSP0->SR & SSP_SR_BSY) ; while (LPC_SSP0->SR & SSP_SR_RNE) (void)LPC_SSP0->DR; }
static void all(uint8_t reg, uint8_t val) {        /* the same register and value in all four chips */
    CS_LOW();
    for (int c = 0; c < 4; c++) word(((uint16_t)reg << 8) | val);
    flush(); CS_HIGH();
}

static const uint8_t font[8][5] = {                /* P I N F O R G E, columns, bit 0 = top row */
    {0x7F, 0x09, 0x09, 0x09, 0x06}, {0x00, 0x41, 0x7F, 0x41, 0x00}, {0x7F, 0x04, 0x08, 0x10, 0x7F}, {0x7F, 0x09, 0x09, 0x09, 0x01},
    {0x3E, 0x41, 0x41, 0x41, 0x3E}, {0x7F, 0x09, 0x19, 0x29, 0x46}, {0x3E, 0x41, 0x49, 0x49, 0x7A}, {0x7F, 0x49, 0x49, 0x49, 0x41}};
#define TEXTW (8 * 6)                              /* 8 letters of 5 columns + 1 blank column */
#define STRIP (TEXTW + 32)                         /* the text, then a blank screen so it scrolls out before it comes in again */
static uint8_t strip[STRIP];

static void show(int off) {                        /* the 32 columns starting at 'off' */
    for (int row = 0; row < 8; row++) {
        CS_LOW();
        for (int chip = 3; chip >= 0; chip--) {    /* the far chip first */
            uint8_t b = 0;
            for (int k = 0; k < 8; k++)
                b |= ((strip[(off + chip * 8 + k) % STRIP] >> row) & 1) << (7 - k);
            word(((uint16_t)(row + 1) << 8) | b);
        }
        flush(); CS_HIGH();
    }
}

int main(void) {
    LPC_PINCON->PINSEL0 |= 2u << 30;               /* P0.15 = SCK0  */
    LPC_PINCON->PINSEL1 |= 2u << 4;                /* P0.18 = MOSI0 */
    LPC_GPIO0->FIODIR |= 1u << 16; CS_HIGH();
    LPC_SC->PCONP |= PCONP_PCSSP0;
    LPC_SC->PCLKSEL1 = (LPC_SC->PCLKSEL1 & ~(3u << 10)) | (1u << 10);   /* PCLK_SSP0 = CCLK */
    LPC_SSP0->CR0 = 15;                            /* 16-bit frames = one MAX7219 word, SPI mode 0 */
    LPC_SSP0->CPSR = 2;                            /* SCK = 4 MHz / 2 = 2 MHz (the chip allows 10 MHz) */
    LPC_SSP0->CR1 = SSP_CR1_SSE;
    SysTick->LOAD = 4000 - 1; SysTick->CTRL = 7;

    for (int g = 0; g < 8; g++) for (int c = 0; c < 5; c++) strip[g * 6 + c] = font[g][c];
    all(0x0F, 0);                                  /* display test off */
    all(0x09, 0);                                  /* no decode: the bytes are LEDs */
    all(0x0B, 7);                                  /* scan limit: all 8 rows */
    all(0x0A, 3);                                  /* intensity 3 of 15 */
    for (int r = 1; r <= 8; r++) all(r, 0);        /* clear */
    all(0x0C, 1);                                  /* leave shutdown (power-up state) */

    for (int off = 0;; off = (off + 1) % STRIP) {
        show(off);
        wait(60);
    }
}

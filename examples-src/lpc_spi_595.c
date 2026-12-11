#include <stdint.h>
#include "lpc17xx.h"

/* SSP0 (SPI) drives a 74HC595 shift register with 8 LEDs on Q0-Q7: a lit LED sweeps back and forth.
   Wiring: P0.15 SCK0 -> SRCLK, P0.18 MOSI0 -> SER, P0.16 (plain GPIO) -> RCLK. OE to GND, SRCLR to 3V3.
   One frame = one byte. RCLK must be pulsed only AFTER the frame has been clocked out completely (BSY = 0), otherwise the byte is cut. */
static volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }

static void spi_send(uint8_t b) {
    LPC_SSP0->DR = b;
    while (LPC_SSP0->SR & SSP_SR_BSY) ;           /* wait until the frame is out */
    (void)LPC_SSP0->DR;                            /* discard the received frame (keeps the RX FIFO empty) */
    LPC_GPIO0->FIOSET = 1u << 16;                  /* RCLK rising edge: copy the shift register to the outputs */
    LPC_GPIO0->FIOCLR = 1u << 16;
}

int main(void) {
    LPC_PINCON->PINSEL0 |= 2u << 30;               /* P0.15 = SCK0  */
    LPC_PINCON->PINSEL1 |= 2u << 4;                /* P0.18 = MOSI0 */
    LPC_GPIO0->FIODIR |= 1u << 16;                 /* P0.16 = RCLK (GPIO) */
    LPC_SC->PCONP |= PCONP_PCSSP0;
    LPC_SSP0->CR0 = 7;                             /* 8-bit frames, SPI mode 0 (CPOL = 0, CPHA = 0), SCR = 0 */
    LPC_SSP0->CPSR = 8;                            /* SCK = PCLK / 8 = 125 kHz (PCLK = CCLK / 4 = 1 MHz) */
    LPC_SSP0->CR1 = SSP_CR1_SSE;                   /* master, enabled */
    SysTick->LOAD = 4000 - 1; SysTick->CTRL = 7;
    int pos = 0, dir = 1; uint32_t next = 80;
    for (;;) {
        if (ms >= next) {
            next += 80;
            spi_send((uint8_t)(1u << pos));
            if (pos == 7) dir = -1; else if (pos == 0) dir = 1;
            pos += dir;
        }
    }
}

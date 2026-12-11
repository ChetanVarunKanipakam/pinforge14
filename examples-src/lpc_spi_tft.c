#include <stdint.h>
#include "lpc17xx.h"

/* SSP0 (SPI) drives a 1.8" ST7735 TFT (128 x 160, RGB565): reset and start-up sequence, colour bars, a gradient, text, a frame and a bouncing square (drawn without flicker).
   Wiring: P0.15 SCK0 -> SCK, P0.18 MOSI0 -> MOSI, P0.16 (GPIO) -> CS, P0.4 -> DC (A0), P0.5 -> RST, LED (backlight) and VCC on 3.3 V, GND. UART0 prints progress (9615 baud).
   DC low = command byte, DC high = parameter / pixel bytes: wait for SSP BSY = 0 before changing DC. Pixels are 2 bytes, high byte first (RGB565).
   After reset the controller sleeps: SLPOUT (0x11), wait 120 ms, COLMOD 0x05 (16 bit), MADCTL, DISPON (0x29). Then CASET (0x2A), RASET (0x2B), RAMWR (0x2C) and the pixels. */
static volatile uint32_t ms;
void SysTick_Handler(void) { ms++; }
static void wait(uint32_t t) { uint32_t e = ms + t; while (ms < e) ; }
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
#define DC (1u << 4)
#define RST (1u << 5)
#define CS (1u << 16)

static void flush(void) { while (LPC_SSP0->SR & SSP_SR_BSY) ; while (LPC_SSP0->SR & SSP_SR_RNE) (void)LPC_SSP0->DR; }
static void tx(uint8_t b) { while (!(LPC_SSP0->SR & SSP_SR_TNF)) ; LPC_SSP0->DR = b; while (LPC_SSP0->SR & SSP_SR_RNE) (void)LPC_SSP0->DR; }
static void cmd(uint8_t c) { flush(); LPC_GPIO0->FIOCLR = DC; tx(c); flush(); LPC_GPIO0->FIOSET = DC; }
static void tx16(uint16_t v) { tx(v >> 8); tx(v & 255); }
static void window(int x0, int y0, int x1, int y1) {
    cmd(0x2A); tx16(x0); tx16(x1);
    cmd(0x2B); tx16(y0); tx16(y1);
    cmd(0x2C);
}
static void fill(int x, int y, int w, int h, uint16_t c) {
    window(x, y, x + w - 1, y + h - 1);
    for (int n = w * h; n > 0; n--) tx16(c);
}
static const uint8_t font[8][5] = {                /* P I N F O R G E, columns, bit 0 = top row */
    {0x7F, 0x09, 0x09, 0x09, 0x06}, {0x00, 0x41, 0x7F, 0x41, 0x00}, {0x7F, 0x04, 0x08, 0x10, 0x7F}, {0x7F, 0x09, 0x09, 0x09, 0x01},
    {0x3E, 0x41, 0x41, 0x41, 0x3E}, {0x7F, 0x09, 0x19, 0x29, 0x46}, {0x3E, 0x41, 0x49, 0x49, 0x7A}, {0x7F, 0x49, 0x49, 0x49, 0x41}};
static void glyph(int x, int y, int g, uint16_t fg, uint16_t bg) {           /* 5 x 7 scaled by 2 */
    window(x, y, x + 9, y + 13);
    for (int row = 0; row < 14; row++)
        for (int col = 0; col < 10; col++) tx16(((font[g][col / 2] >> (row / 2)) & 1) ? fg : bg);
}

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_PINCON->PINSEL0 |= 2u << 30;                 /* P0.15 = SCK0 */
    LPC_PINCON->PINSEL1 |= 2u << 4;                  /* P0.18 = MOSI0 */
    LPC_GPIO0->FIODIR |= DC | RST | CS;
    LPC_GPIO0->FIOSET = DC | RST | CS;
    LPC_SC->PCONP |= PCONP_PCSSP0;
    LPC_SC->PCLKSEL1 = (LPC_SC->PCLKSEL1 & ~(3u << 10)) | (1u << 10);   /* PCLK_SSP0 = CCLK */
    LPC_SSP0->CR0 = 7;                               /* 8-bit frames, SPI mode 0 */
    LPC_SSP0->CPSR = 2;                              /* SCK = 4 MHz / 2 = 2 MHz */
    LPC_SSP0->CR1 = SSP_CR1_SSE;
    SysTick->LOAD = 4000 - 1; SysTick->CTRL = 7;

    LPC_GPIO0->FIOCLR = RST; wait(20); LPC_GPIO0->FIOSET = RST; wait(150);   /* hardware reset */
    LPC_GPIO0->FIOCLR = CS;                          /* the display is the only device: CS low for good */
    cmd(0x01); wait(150);                            /* software reset */
    cmd(0x11); wait(150);                            /* sleep out: the controller needs about 120 ms */
    cmd(0x3A); tx(0x05);                             /* 16 bit pixels */
    cmd(0x36); tx(0x00);                             /* MADCTL: normal orientation, RGB order */
    cmd(0x29); wait(100);                            /* display on */
    puts_("ST7735 on: drawing\r\n");

    fill(0, 0, 128, 160, 0x0000);
    static const uint16_t bars[8] = {0xF800, 0x07E0, 0x001F, 0xFFE0, 0x07FF, 0xF81F, 0xFFFF, 0x8410};
    for (int i = 0; i < 8; i++) fill(i * 16, 4, 16, 40, bars[i]);
    window(0, 48, 127, 63);                          /* blue -> red gradient */
    for (int y = 0; y < 16; y++) for (int x = 0; x < 128; x++) { uint16_t r = x * 31 / 127, b = 31 - r; tx16((r << 11) | b); }
    for (int g = 0; g < 8; g++) glyph(16 + g * 12, 72, g, 0xFFFF, 0x0000);
    fill(0, 0, 128, 1, 0x07E0); fill(0, 159, 128, 1, 0x07E0); fill(0, 0, 1, 160, 0x07E0); fill(127, 0, 1, 160, 0x07E0);
    puts_("done, animating\r\n");

    int x = 20, y = 110, dx = 3, dy = 2;
    for (;;) {
        int nx = x + dx, ny = y + dy;
        if (nx < 3 || nx > 116) { dx = -dx; nx = x + dx; }
        if (ny < 100 || ny > 148) { dy = -dy; ny = y + dy; }
        /* one window that covers the old and the new square, streamed once: the square is never erased on the screen before it is drawn again (no flicker) */
        int x0 = x < nx ? x : nx, y0 = y < ny ? y : ny, x1 = (x > nx ? x : nx) + 7, y1 = (y > ny ? y : ny) + 7;
        window(x0, y0, x1, y1);
        for (int py = y0; py <= y1; py++)
            for (int px = x0; px <= x1; px++)
                tx16((px >= nx && px < nx + 8 && py >= ny && py < ny + 8) ? 0xFFE0 : 0x0000);
        x = nx; y = ny;
        wait(20);
    }
}

#include <stdint.h>
#include "lpc17xx.h"

/* DHT11 on P2.0 (DATA), results on UART0 (9615 baud). The data line is open drain: FIODIR = 1 with the latch at 0 pulls it low, FIODIR = 0
   releases it and the module's pull-up raises it. Protocol: low for 20 ms, release; the sensor answers 30 us later with 80 us low + 80 us high,
   then 40 bits (50 us low, then 26 us high = 0 / 70 us high = 1). Timer0 counts microseconds (PCLK = 1 MHz). 1 s power-up, 1 s between reads. */
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }

static uint32_t us_now(void) { return LPC_TIM0->TC; }
static void wait_us(uint32_t n) { uint32_t t = us_now(); while (us_now() - t < n); }
static void wait_ms(uint32_t n) { while (n--) wait_us(1000); }
static int wait_level(int level, uint32_t timeout) {
    uint32_t t = us_now();
    while ((int)(LPC_GPIO2->FIOPIN & 1) != level) if (us_now() - t > timeout) return -1;
    return (int)(us_now() - t);
}
/* 0 = ok, 1 = no answer, 2 = timing error, 3 = checksum error, 4 = DATA stays low */
static int dht_read(uint8_t b[5]) {
    LPC_GPIO2->FIOCLR = 1u; LPC_GPIO2->FIODIR |= 1u;               /* pull DATA low */
    wait_ms(20);
    LPC_GPIO2->FIODIR &= ~1u;                                      /* release */
    if (wait_level(1, 150) < 0) return 4;                          /* the pull-up must raise the line */
    if (wait_level(0, 200) < 0) return 1;
    if (wait_level(1, 150) < 0) return 2;
    if (wait_level(0, 150) < 0) return 2;
    for (int i = 0; i < 5; i++) {
        b[i] = 0;
        for (int k = 0; k < 8; k++) {
            if (wait_level(1, 100) < 0) return 2;
            int w = wait_level(0, 150);
            if (w < 0) return 2;
            b[i] = (uint8_t)((b[i] << 1) | (w > 45));
        }
    }
    return (uint8_t)(b[0] + b[1] + b[2] + b[3]) == b[4] ? 0 : 3;
}

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_TIM0->PR = 0; LPC_TIM0->TCR = 1;
    puts_("DHT11 on P2.0: waiting 1.5 s for the sensor to power up\r\n");
    wait_ms(1500);
    for (;;) {
        uint8_t b[5];
        int r = dht_read(b);
        if (r == 0) { puts_("DHT11: "); putu(b[2]); puts_(" C   "); putu(b[0]); puts_(" % humidity\r\n"); }
        else puts_(r == 1 ? "no answer from the DHT11\r\n" : r == 2 ? "DHT11 timing error\r\n" : r == 3 ? "DHT11 checksum error\r\n" : "DATA stays low: no pull-up resistor, no power, or a wiring error\r\n");
        wait_ms(2000);
    }
}

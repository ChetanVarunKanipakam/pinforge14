#include <stdint.h>
#include "lpc17xx.h"

/* HC-SR04 ultrasonic sensor: TRIG on P2.0, ECHO on P2.1, results on UART0 (9615 baud). The sensor needs 5 V: the board has no 5 V pin, so the
   circuit has a 5 V supply part (its GND is tied to the board GND). ECHO is a 5 V signal; LPC1768 pins are 5 V tolerant.
   Timer0 counts microseconds (PCLK = CCLK / 4 = 1 MHz, prescaler 0). A 12 us pulse on TRIG, then ECHO is high for 58.3 us per cm. */
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }

static uint32_t us_now(void) { return LPC_TIM0->TC; }
static void wait_us(uint32_t n) { uint32_t t = us_now(); while (us_now() - t < n); }
static void wait_ms(uint32_t n) { while (n--) wait_us(1000); }
static int wait_echo(int level, uint32_t timeout) {            /* time waited in us, or -1 */
    uint32_t t = us_now();
    while (((LPC_GPIO2->FIOPIN >> 1) & 1) != (uint32_t)level) if (us_now() - t > timeout) return -1;
    return (int)(us_now() - t);
}

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_GPIO2->FIODIR |= 1u << 0;                                /* P2.0 TRIG output, P2.1 ECHO input */
    LPC_TIM0->PR = 0; LPC_TIM0->TCR = 1;
    puts_("HC-SR04: TRIG = P2.0, ECHO = P2.1\r\n");
    for (;;) {
        LPC_GPIO2->FIOSET = 1u; wait_us(12); LPC_GPIO2->FIOCLR = 1u;
        if (wait_echo(1, 2000) < 0) { puts_("no echo: is the sensor wired and powered with 5 V?\r\n"); wait_ms(500); continue; }
        int w = wait_echo(0, 45000);
        if (w < 0) puts_("echo never ended\r\n");
        else {
            uint32_t mm = (uint32_t)w * 343u / 2000u;
            if (mm > 4000) puts_("out of range (nothing within 4 m)\r\n");
            else { puts_("distance = "); putu(mm / 10); putc_('.'); putu(mm % 10); puts_(" cm   (echo "); putu((uint32_t)w); puts_(" us)\r\n"); }
        }
        wait_ms(300);
    }
}

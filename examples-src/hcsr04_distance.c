/* HC-SR04 ultrasonic distance sensor: TRIG on PB0, ECHO on PB1, results on USART1 (PA9, 115200 baud).
   A 12 us pulse on TRIG makes the sensor send 8 bursts at 40 kHz; about 300 us later ECHO goes high and stays high for the round-trip time
   of the sound: 58.3 us per cm. TIM2 runs at 1 MHz and is used as a microsecond stopwatch. The sensor needs 5 V (the 5V pin of the Blue Pill).
   Select the sensor and change "distance" in the inspector while the program runs. */
#define RCC_APB2ENR (*(volatile unsigned *)0x40021018)
#define RCC_APB1ENR (*(volatile unsigned *)0x4002101C)
#define GPIOA_CRH   (*(volatile unsigned *)0x40010804)
#define GPIOB_CRL   (*(volatile unsigned *)0x40010C00)
#define GPIOB_IDR   (*(volatile unsigned *)0x40010C08)
#define GPIOB_BSRR  (*(volatile unsigned *)0x40010C10)
#define TIM2_CR1    (*(volatile unsigned *)0x40000000)
#define TIM2_EGR    (*(volatile unsigned *)0x40000014)
#define TIM2_CNT    (*(volatile unsigned *)0x40000024)
#define TIM2_PSC    (*(volatile unsigned *)0x40000028)
#define TIM2_ARR    (*(volatile unsigned *)0x4000002C)
#define USART1_SR   (*(volatile unsigned *)0x40013800)
#define USART1_DR   (*(volatile unsigned *)0x40013804)
#define USART1_BRR  (*(volatile unsigned *)0x40013808)
#define USART1_CR1  (*(volatile unsigned *)0x4001380C)

static void tx(char c) { while (!(USART1_SR & 0x80)); USART1_DR = c; }
static void say(const char *s) { while (*s) tx(*s++); }
static void num(unsigned v) { char b[11]; int i = 0; do { b[i++] = '0' + v % 10; v /= 10; } while (v); while (i) tx(b[--i]); }

static unsigned us_now(void) { return TIM2_CNT & 0xFFFF; }
static void wait_us(unsigned n) { unsigned t = us_now(); while (((us_now() - t) & 0xFFFF) < n); }
static void wait_ms(unsigned n) { while (n--) wait_us(1000); }
/* wait until ECHO (PB1) reaches "level"; returns the time waited in us, or -1 after "timeout" us */
static int wait_echo(int level, unsigned timeout) {
    unsigned t = us_now();
    while (((GPIOB_IDR >> 1) & 1) != (unsigned)level) if (((us_now() - t) & 0xFFFF) > timeout) return -1;
    return (int)((us_now() - t) & 0xFFFF);
}

int main(void) {
    RCC_APB2ENR |= (1u << 2) | (1u << 3) | (1u << 14);            /* GPIOA, GPIOB, USART1 */
    RCC_APB1ENR |= 1u;                                            /* TIM2 */
    GPIOA_CRH = (GPIOA_CRH & ~0xF0u) | 0xB0u;                     /* PA9 alternate function push-pull */
    USART1_BRR = 69; USART1_CR1 = (1u << 13) | (1u << 3);
    GPIOB_CRL = (GPIOB_CRL & ~0xFFu) | 0x42u;                     /* PB0 output (TRIG), PB1 floating input (ECHO) */
    TIM2_PSC = 7; TIM2_ARR = 0xFFFF; TIM2_EGR = 1; TIM2_CR1 = 1;  /* 8 MHz / 8 = 1 MHz: one count per microsecond */
    say("HC-SR04: TRIG = PB0, ECHO = PB1\r\n");
    for (;;) {
        GPIOB_BSRR = 1u; wait_us(12); GPIOB_BSRR = 1u << 16;      /* 12 us pulse */
        if (wait_echo(1, 2000) < 0) { say("no echo: is the sensor wired and powered with 5 V?\r\n"); wait_ms(500); continue; }
        int w = wait_echo(0, 45000);
        if (w < 0) say("echo never ended\r\n");
        else {
            unsigned mm = (unsigned)w * 343u / 2000u;             /* mm = us x 0.343 / 2 */
            if (mm > 4000) say("out of range (nothing within 4 m)\r\n");
            else { say("distance = "); num(mm / 10); tx('.'); num(mm % 10); say(" cm   (echo "); num((unsigned)w); say(" us)\r\n"); }
        }
        wait_ms(300);                                             /* at least 60 ms between measurements */
    }
}

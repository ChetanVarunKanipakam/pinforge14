/* DHT11 temperature + humidity sensor on PB0 (DATA), results on USART1 (PA9, 115200 baud).
   One-wire protocol: pull DATA low for at least 18 ms, release it (the pull-up brings it high); the sensor answers 30 us later with
   80 us low + 80 us high, then 40 bits: 50 us low followed by 26 us high (0) or 70 us high (1): 8-bit humidity, 8 decimals, 8-bit
   temperature, 8 decimals, checksum. The sensor ignores everything for 1 s after power-up and needs 1 s between reads.
   TIM2 is a 1 MHz microsecond stopwatch. Change temperature / humidity in the inspector while the program runs. */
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
/* wait until DATA (PB0) reaches "level"; returns the time waited in us, or -1 after "timeout" us */
static int wait_level(int level, unsigned timeout) {
    unsigned t = us_now();
    while ((GPIOB_IDR & 1) != (unsigned)level) if (((us_now() - t) & 0xFFFF) > timeout) return -1;
    return (int)((us_now() - t) & 0xFFFF);
}

/* 0 = ok, 1 = no answer, 2 = timing error, 3 = checksum error, 4 = DATA stays low */
static int dht_read(unsigned char b[5]) {
    GPIOB_CRL = (GPIOB_CRL & ~0xFu) | 0x2u;                        /* PB0 output push-pull */
    GPIOB_BSRR = 1u << 16; wait_ms(20);                            /* start signal: low for 20 ms */
    GPIOB_CRL = (GPIOB_CRL & ~0xFu) | 0x4u;                        /* release: floating input, the pull-up raises the line */
    if (wait_level(1, 150) < 0) return 4;                          /* the pull-up must raise the line: if not, no pull-up / no power / wiring */
    if (wait_level(0, 200) < 0) return 1;                          /* sensor pulls low after ~30 us */
    if (wait_level(1, 150) < 0) return 2;                          /* 80 us low */
    if (wait_level(0, 150) < 0) return 2;                          /* 80 us high */
    for (int i = 0; i < 5; i++) {
        b[i] = 0;
        for (int k = 0; k < 8; k++) {
            if (wait_level(1, 100) < 0) return 2;                  /* 50 us low */
            int w = wait_level(0, 150);                            /* high: 26 us = 0, 70 us = 1 */
            if (w < 0) return 2;
            b[i] = (unsigned char)((b[i] << 1) | (w > 45));
        }
    }
    return (unsigned char)(b[0] + b[1] + b[2] + b[3]) == b[4] ? 0 : 3;
}

int main(void) {
    RCC_APB2ENR |= (1u << 2) | (1u << 3) | (1u << 14);
    RCC_APB1ENR |= 1u;
    GPIOA_CRH = (GPIOA_CRH & ~0xF0u) | 0xB0u;
    USART1_BRR = 69; USART1_CR1 = (1u << 13) | (1u << 3);
    TIM2_PSC = 7; TIM2_ARR = 0xFFFF; TIM2_EGR = 1; TIM2_CR1 = 1;
    say("DHT11 on PB0: waiting 1.5 s for the sensor to power up\r\n");
    wait_ms(1500);
    for (;;) {
        unsigned char b[5];
        int r = dht_read(b);
        if (r == 0) { say("DHT11: "); num(b[2]); say(" C   "); num(b[0]); say(" % humidity\r\n"); }
        else say(r == 1 ? "no answer from the DHT11\r\n" : r == 2 ? "DHT11 timing error\r\n" : r == 3 ? "DHT11 checksum error\r\n" : "DATA stays low: no pull-up resistor, no power, or a wiring error\r\n");
        wait_ms(2000);
    }
}

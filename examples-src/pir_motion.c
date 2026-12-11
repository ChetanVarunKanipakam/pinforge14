/* PIR motion sensor (HC-SR501) on PB0, the on-board LED (PC13, active low) shows motion, messages on USART1 (PA9, 115200 baud).
   The sensor needs 5 V (the 5V pin of the Blue Pill) and a warm-up; press "Trigger motion" in the inspector after the warm-up (5 s here,
   30-60 s on a real part). OUT stays high for the hold time, then the sensor is blind for about 2.5 s. */
#define RCC_APB2ENR (*(volatile unsigned *)0x40021018)
#define GPIOA_CRH   (*(volatile unsigned *)0x40010804)
#define GPIOB_CRL   (*(volatile unsigned *)0x40010C00)
#define GPIOB_IDR   (*(volatile unsigned *)0x40010C08)
#define GPIOB_BRR   (*(volatile unsigned *)0x40010C14)
#define GPIOC_CRH   (*(volatile unsigned *)0x40011004)
#define GPIOC_BSRR  (*(volatile unsigned *)0x40011010)
#define USART1_SR   (*(volatile unsigned *)0x40013800)
#define USART1_DR   (*(volatile unsigned *)0x40013804)
#define USART1_BRR  (*(volatile unsigned *)0x40013808)
#define USART1_CR1  (*(volatile unsigned *)0x4001380C)

static void tx(char c) { while (!(USART1_SR & 0x80)); USART1_DR = c; }
static void say(const char *s) { while (*s) tx(*s++); }
static void delay(volatile unsigned n) { while (n--); }

int main(void) {
    RCC_APB2ENR |= (1u << 2) | (1u << 3) | (1u << 4) | (1u << 14);   /* GPIOA, GPIOB, GPIOC, USART1 */
    GPIOA_CRH = (GPIOA_CRH & ~0xF0u) | 0xB0u;
    USART1_BRR = 69; USART1_CR1 = (1u << 13) | (1u << 3);
    GPIOB_CRL = (GPIOB_CRL & ~0xFu) | 0x8u; GPIOB_BRR = 1u;           /* PB0 input with pull-down */
    GPIOC_CRH = (GPIOC_CRH & ~0x00F00000u) | 0x00200000u;             /* PC13 output */
    GPIOC_BSRR = 1u << 13;                                            /* LED off */
    say("PIR on PB0: it warms up for a few seconds, then press 'Trigger motion'\r\n");
    unsigned last = 0;
    for (;;) {
        unsigned now = GPIOB_IDR & 1;
        if (now != last) {
            last = now;
            GPIOC_BSRR = now ? (1u << 29) : (1u << 13);               /* LED on while there is motion */
            say(now ? "motion detected\r\n" : "quiet again\r\n");
        }
        delay(2000);
    }
}

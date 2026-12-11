/* Signals for the oscilloscope. Wire the scope probes to:
     PA0  TIM2 channel 1: PWM 1 kHz, duty 25 %
     PA6  TIM3 channel 1: PWM 2.5 kHz, duty 50 %
     PA9  USART1 TX: the character 'U' (0x55) every 2 ms at 9600 baud: a burst of a 4.8 kHz square wave (10 bits of 104 us), then idle high
     PB0  GPIO toggled by SysTick every millisecond: 500 Hz square wave
   Try: measurements (frequency, duty), the trigger level / slope, 1 ms/div and 20 us/div, cursors on the UART bit width. */
#define RCC_APB2ENR (*(volatile unsigned *)0x40021018)
#define RCC_APB1ENR (*(volatile unsigned *)0x4002101C)
#define GPIOA_CRL   (*(volatile unsigned *)0x40010800)
#define GPIOA_CRH   (*(volatile unsigned *)0x40010804)
#define GPIOB_CRL   (*(volatile unsigned *)0x40010C00)
#define GPIOB_BSRR  (*(volatile unsigned *)0x40010C10)
#define TIM2_CR1    (*(volatile unsigned *)0x40000000)
#define TIM2_EGR    (*(volatile unsigned *)0x40000014)
#define TIM2_CCMR1  (*(volatile unsigned *)0x40000018)
#define TIM2_CCER   (*(volatile unsigned *)0x40000020)
#define TIM2_PSC    (*(volatile unsigned *)0x40000028)
#define TIM2_ARR    (*(volatile unsigned *)0x4000002C)
#define TIM2_CCR1   (*(volatile unsigned *)0x40000034)
#define TIM3_CR1    (*(volatile unsigned *)0x40000400)
#define TIM3_EGR    (*(volatile unsigned *)0x40000414)
#define TIM3_CCMR1  (*(volatile unsigned *)0x40000418)
#define TIM3_CCER   (*(volatile unsigned *)0x40000420)
#define TIM3_PSC    (*(volatile unsigned *)0x40000428)
#define TIM3_ARR    (*(volatile unsigned *)0x4000042C)
#define TIM3_CCR1   (*(volatile unsigned *)0x40000434)
#define USART1_SR   (*(volatile unsigned *)0x40013800)
#define USART1_DR   (*(volatile unsigned *)0x40013804)
#define USART1_BRR  (*(volatile unsigned *)0x40013808)
#define USART1_CR1  (*(volatile unsigned *)0x4001380C)
#define STK_CTRL    (*(volatile unsigned *)0xE000E010)
#define STK_LOAD    (*(volatile unsigned *)0xE000E014)

static volatile unsigned level, ticks;
void SysTick_Handler(void) {
    level ^= 1; GPIOB_BSRR = level ? 1u : (1u << 16);
    if (!(++ticks & 1) && (USART1_SR & 0x80)) USART1_DR = 'U';      /* one frame every 2 ms: slower than the line rate, so the transmitter never queues up */
}

int main(void) {
    RCC_APB2ENR |= (1u << 2) | (1u << 3) | (1u << 14);              /* GPIOA, GPIOB, USART1 */
    RCC_APB1ENR |= 3u;                                              /* TIM2, TIM3 */
    GPIOA_CRL = (GPIOA_CRL & ~0x0F00000Fu) | 0x0B00000Bu;           /* PA0, PA6: alternate function push-pull */
    GPIOA_CRH = (GPIOA_CRH & ~0xF0u) | 0xB0u;                       /* PA9: USART1 TX */
    GPIOB_CRL = (GPIOB_CRL & ~0xFu) | 0x2u;                         /* PB0: output */
    TIM2_PSC = 7; TIM2_ARR = 999; TIM2_CCR1 = 250;                  /* 8 MHz / 8 = 1 MHz: period 1000 us, high for 250 us */
    TIM2_CCMR1 = 0x60; TIM2_CCER = 1; TIM2_EGR = 1; TIM2_CR1 = 1;   /* PWM mode 1 */
    TIM3_PSC = 7; TIM3_ARR = 399; TIM3_CCR1 = 200;                  /* period 400 us, high for 200 us */
    TIM3_CCMR1 = 0x60; TIM3_CCER = 1; TIM3_EGR = 1; TIM3_CR1 = 1;
    USART1_BRR = 833; USART1_CR1 = (1u << 13) | (1u << 3);          /* 8 MHz / 833 = 9604 baud */
    STK_LOAD = 8000 - 1; STK_CTRL = 7;                              /* 1 ms tick */
    for (;;);
}

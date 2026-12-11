/* LDR light sensor module (AO on PA0 = ADC1 channel 0) and NTC temperature module (OUT on PA1 = channel 1), results on USART1 (115200 baud).
   The NTC is a 10 k / B = 3950 thermistor in a divider with 10 k, so the temperature is
   T = 1 / (ln(R / 10k) / 3950 + 1 / 298.15) - 273.15  with  R / 10k = ADC / (4095 - ADC)   (the Arduino / Wokwi formula).
   The LED on PC13 lights when it is dark (ADC below a quarter of full scale). Change "light" and "temperature" in the inspector. */
#define RCC_APB2ENR (*(volatile unsigned *)0x40021018)
#define GPIOA_CRH   (*(volatile unsigned *)0x40010804)
#define GPIOA_CRL   (*(volatile unsigned *)0x40010800)
#define GPIOC_CRH   (*(volatile unsigned *)0x40011004)
#define GPIOC_BSRR  (*(volatile unsigned *)0x40011010)
#define ADC1_SR     (*(volatile unsigned *)0x40012400)
#define ADC1_CR2    (*(volatile unsigned *)0x40012408)
#define ADC1_SQR3   (*(volatile unsigned *)0x40012434)
#define ADC1_DR     (*(volatile unsigned *)0x4001244C)
#define USART1_SR   (*(volatile unsigned *)0x40013800)
#define USART1_DR   (*(volatile unsigned *)0x40013804)
#define USART1_BRR  (*(volatile unsigned *)0x40013808)
#define USART1_CR1  (*(volatile unsigned *)0x4001380C)

static void tx(char c) { while (!(USART1_SR & 0x80)); USART1_DR = c; }
static void say(const char *s) { while (*s) tx(*s++); }
static void num(unsigned v) { char b[11]; int i = 0; do { b[i++] = '0' + v % 10; v /= 10; } while (v); while (i) tx(b[--i]); }
static void delay(volatile unsigned n) { while (n--); }

static unsigned adc_read(unsigned ch) {
    ADC1_SQR3 = ch;
    ADC1_CR2 |= (1u << 22);                                        /* start conversion */
    while (!(ADC1_SR & 2));
    return ADC1_DR;
}
static float ln_(float x) {                                        /* natural logarithm without libm */
    int k = 0;
    while (x > 1.5f) { x *= 0.5f; k++; }
    while (x < 0.75f) { x *= 2.0f; k--; }
    float y = (x - 1.0f) / (x + 1.0f), y2 = y * y;
    return y * (2.0f + y2 * (2.0f / 3 + y2 * (2.0f / 5 + y2 * (2.0f / 7)))) + (float)k * 0.69314718f;
}

int main(void) {
    RCC_APB2ENR |= (1u << 2) | (1u << 4) | (1u << 9) | (1u << 14);   /* GPIOA, GPIOC, ADC1, USART1 */
    GPIOA_CRL &= ~0xFFu;                                           /* PA0, PA1 analog inputs */
    GPIOA_CRH = (GPIOA_CRH & ~0xF0u) | 0xB0u;
    GPIOC_CRH = (GPIOC_CRH & ~0x00F00000u) | 0x00200000u;
    USART1_BRR = 69; USART1_CR1 = (1u << 13) | (1u << 3);
    ADC1_CR2 = 1; ADC1_CR2 |= 4; while (ADC1_CR2 & 4);             /* power up + calibrate */
    say("LDR on PA0, NTC on PA1\r\n");
    for (;;) {
        unsigned l = adc_read(0), n = adc_read(1);
        if (n == 0) n = 1; if (n > 4094) n = 4094;
        float t = 1.0f / (ln_((float)n / (4095.0f - (float)n)) / 3950.0f + 1.0f / 298.15f) - 273.15f;
        int t10 = (int)(t * 10.0f + (t >= 0 ? 0.5f : -0.5f));
        say("light ADC = "); num(l); say("  ("); num(l * 100 / 4095); say(" %)   NTC ADC = "); num(n); say("  temperature = ");
        if (t10 < 0) { tx('-'); t10 = -t10; }
        num((unsigned)t10 / 10); tx('.'); num((unsigned)t10 % 10); say(" C\r\n");
        GPIOC_BSRR = l < 1024 ? (1u << 29) : (1u << 13);            /* LED on (PC13 low) when dark */
        delay(300000);
    }
}

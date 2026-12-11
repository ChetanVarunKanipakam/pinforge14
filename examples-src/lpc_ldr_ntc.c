#include <stdint.h>
#include "lpc17xx.h"

/* LDR light module (AO on P1.31 = AD0.5) and NTC temperature module (OUT on P1.30 = AD0.4), results on UART0 (9615 baud).
   Both pins are switched to their ADC function in PINSEL3 with no pull resistor in PINMODE3. The NTC (10 k, B = 3950) is read with
   T = 1 / (ln(R / 10k) / 3950 + 1 / 298.15) - 273.15 and R / 10k = ADC / (4095 - ADC). The LED on P2.0 would show darkness (not wired here). */
static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void putu(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }
static void delay(volatile uint32_t n) { while (n--); }

static uint32_t adc_read(uint32_t ch) {
    LPC_ADC->ADCR = (1u << ch) | (3u << 8) | ADCR_PDN;              /* select the channel, 250 kHz ADC clock */
    LPC_ADC->ADCR |= ADCR_START_NOW;
    uint32_t v; do { v = LPC_ADC->ADGDR; } while (!(v & ADGDR_DONE));
    LPC_ADC->ADCR &= ~(7u << 24);
    return (v >> 4) & 0xFFF;
}
static float ln_(float x) {
    int k = 0;
    while (x > 1.5f) { x *= 0.5f; k++; }
    while (x < 0.75f) { x *= 2.0f; k--; }
    float y = (x - 1.0f) / (x + 1.0f), y2 = y * y;
    return y * (2.0f + y2 * (2.0f / 3 + y2 * (2.0f / 5 + y2 * (2.0f / 7)))) + (float)k * 0.69314718f;
}

int main(void) {
    LPC_PINCON->PINSEL0 |= (1u << 4) | (1u << 6);
    LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
    LPC_SC->PCONP |= PCONP_PCADC;
    LPC_PINCON->PINSEL3 |= (3u << 28) | (3u << 30);                 /* P1.30 = AD0.4, P1.31 = AD0.5 */
    LPC_PINCON->PINMODE3 = (LPC_PINCON->PINMODE3 & ~((3u << 28) | (3u << 30))) | (2u << 28) | (2u << 30);
    puts_("LDR on P1.31 (AD0.5), NTC on P1.30 (AD0.4)\r\n");
    for (;;) {
        uint32_t l = adc_read(5), n = adc_read(4);
        if (n == 0) n = 1; if (n > 4094) n = 4094;
        float t = 1.0f / (ln_((float)n / (4095.0f - (float)n)) / 3950.0f + 1.0f / 298.15f) - 273.15f;
        int t10 = (int)(t * 10.0f + (t >= 0 ? 0.5f : -0.5f));
        puts_("light ADC = "); putu(l); puts_("  ("); putu(l * 100 / 4095); puts_(" %)   NTC ADC = "); putu(n); puts_("  temperature = ");
        if (t10 < 0) { putc_('-'); t10 = -t10; }
        putu((uint32_t)t10 / 10); putc_('.'); putu((uint32_t)t10 % 10); puts_(" C\r\n");
        delay(400000);
    }
}

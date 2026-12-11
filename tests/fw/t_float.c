/* soft-float primitives (libgcc __aeabi_*) compared against exact IEEE float32 results computed by the test */
#include <stdint.h>
volatile uint32_t res[40];
static uint32_t bits(float f) { union { float f; uint32_t u; } x; x.f = f; return x.u; }
int main(void) {
    volatile unsigned n = 2093;
    volatile float one = 1.0f, three = 3.0f, k4095 = 4095.0f, half = 0.5f, sev = 7.0f, big = 123456.0f;
    float fa = (float)n;                       /* ui2f */
    res[0] = bits(fa);
    float fb = k4095 - fa;                     /* fsub */
    res[1] = bits(fb);
    res[2] = bits(fa + fb);                    /* fadd */
    res[3] = bits(fa * half);                  /* fmul */
    res[4] = bits(fa / fb);                    /* fdiv */
    res[5] = bits(one / three);
    res[6] = bits(sev * sev);
    res[7] = bits(big / sev);
    res[8] = (uint32_t)(int)(fa / fb * 1000.0f);   /* f2iz */
    res[9] = fa > half ? 1 : 0;                /* fcmpgt */
    res[10] = fa < half ? 1 : 0;               /* fcmplt */
    res[11] = bits((float)(int)-5);            /* i2f negative */
    res[12] = bits(one / sev);
    res[13] = bits(k4095 / fb);
    res[14] = bits(fb / fa);
    res[15] = bits(fa * 10.0f);
    /* a 16-bit shift inside an IT block must not touch the flags: C stays 1 although the shifted-out bit is 0 */
    uint32_t apsr;
    __asm volatile("movs r1, #1\n cmp r1, r1\n mov r3, %1\n it eq\n asreq r2, r3, #31\n it eq\n lsreq r2, r3, #1\n it eq\n lsleq r2, r3, #1\n mrs %0, apsr\n" : "=r"(apsr) : "r"(0x3f000000u) : "r1", "r2", "r3", "cc");
    res[16] = (apsr >> 28) & 15;                /* NZCV: Z = 1 and C = 1 from the CMP => 0b0110 */
    res[39] = 1;
    for (;;);
}

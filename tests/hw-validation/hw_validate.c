/* PinForge <-> real LPC1768 validation firmware.
   Prints one line per measurement on UART0 (P0.2 TXD0 / P0.3 RXD0) at 9600 8N1 and ends with "END".
   Run the SAME .bin on the board and in the PinForge simulator, then diff the two outputs (see README.md).
   Everything runs from the internal 4 MHz RC oscillator, so it is safe on any board (no crystal or flash-timing assumptions).
   Timings are in CPU clock cycles measured with SysTick, so they are independent of the exact RC frequency. */
#include "lpc17xx.h"

/* a free header pin that is left unconnected for test G1 (change if yours is wired to something on the board) */
#define VP_PORT 2
#define VP_PIN  12   /* P2.0-P2.10 are driven by something on the NSK board (scan G7-G9); P2.11 reads 0 after being driven high (G4 on a second board); P2.12 / P2.13 untested */

static LPC_GPIO_TypeDef *const GP[5] = { LPC_GPIO0, LPC_GPIO1, LPC_GPIO2, LPC_GPIO3, LPC_GPIO4 };
static volatile uint32_t *const PM = &LPC_PINCON->PINMODE0;

static void putc_(char c) { while (!(LPC_UART0->LSR & LSR_THRE)); LPC_UART0->THR = c; }
static void puts_(const char *s) { while (*s) putc_(*s++); }
static void hex_(uint32_t v) { puts_("0x"); for (int i = 28; i >= 0; i -= 4) putc_("0123456789ABCDEF"[(v >> i) & 15]); }
static void dec_(uint32_t v) { char b[11]; int n = 0; do { b[n++] = '0' + v % 10; v /= 10; } while (v); while (n) putc_(b[--n]); }
static void lh(const char *id, const char *name, uint32_t v) { puts_(id); putc_(' '); puts_(name); puts_(" = "); hex_(v); puts_("\r\n"); }
static void ld(const char *id, const char *name, uint32_t v) { puts_(id); putc_(' '); puts_(name); puts_(" = "); dec_(v); puts_("\r\n"); }

static inline uint32_t cyc(void) { return SysTick->VAL; }
static inline uint32_t elapsed(uint32_t t0) { return (t0 - SysTick->VAL) & 0xFFFFFF; }
static void feed(void) { LPC_SC->PLL0FEED = 0xAA; LPC_SC->PLL0FEED = 0x55; }

#define GUARD 4000000u   /* every wait loop is bounded so that a disagreement shows up as a printed line instead of a hang */
static int wait_lvl(LPC_GPIO_TypeDef *g, uint32_t bit, int lvl) { uint32_t n = GUARD; while ((((g->FIOPIN & bit) != 0) != lvl) && --n) { } return n != 0; }   /* wait until the pin reads lvl */


void *memset(void *d, int c, unsigned n);   /* the freestanding build has no C library: the compiler turns array initialisers into memset calls (defined at the end, after main) */
static void dma_tests(void);   /* GPDMA lines D (values) / E (cycle counts), also a separate function so that main() is compiled as before */
static void ssp_tests(void);   /* SSP0 lines S / Z: a separate function so that main() (and with it the timing of the older tests) is compiled as before */
static void ssp_drain(void);   /* defined after main(): adding code before main() would move the code of the older tests */
static void ssp_idle(void);

/* time of 8 consecutive Timer0 MR0 match periods in CPU cycles (0 = the flag never came) */
static uint32_t timer_period8(uint32_t pr, uint32_t mr0) {
  LPC_TIM0->TCR = 2; LPC_TIM0->TCR = 0; LPC_TIM0->PR = pr; LPC_TIM0->MR0 = mr0; LPC_TIM0->MCR = 3;   /* reset + set the IR flag on MR0 (NVIC stays disabled, so no interrupt is taken) */
  LPC_TIM0->IR = 0xFF; LPC_TIM0->TCR = 1;
  uint32_t g = GUARD;
  while (!(LPC_TIM0->IR & 1) && --g) { }
  LPC_TIM0->IR = 1;
  uint32_t t0 = cyc();
  for (int i = 0; i < 8 && g; i++) {
    g = GUARD;
    while (!(LPC_TIM0->IR & 1) && --g) { }
    LPC_TIM0->IR = 1;
  }
  uint32_t e = g ? elapsed(t0) : 0;
  LPC_TIM0->TCR = 0;
  return e;
}

int main(void) {
  /* ---- snapshot of registers exactly as the boot ROM leaves them (before we touch anything) ---- */
  uint32_t s_pconp = LPC_SC->PCONP, s_flash = LPC_SC->FLASHCFG, s_pll = LPC_SC->PLL0STAT, s_scs = LPC_SC->SCS, s_src = LPC_SC->CLKSRCSEL,
           s_cclk = LPC_SC->CCLKCFG, s_p0 = LPC_SC->PCLKSEL0, s_p1 = LPC_SC->PCLKSEL1, s_rsid = LPC_SC->RSID,
           s_pinsel0 = LPC_PINCON->PINSEL0, s_pinmode0 = LPC_PINCON->PINMODE0, s_fio0dir = LPC_GPIO0->FIODIR;
  SysTick->LOAD = 0xFFFFFF; SysTick->CTRL = 5;                                  /* free running, CCLK */

  /* ---- UART0 9600 8N1: PCLK = CCLK/4 = 1 MHz;  1e6 / (16 * 6 * (1 + 1/12)) = 9615 baud ---- */
  LPC_PINCON->PINSEL0 = (LPC_PINCON->PINSEL0 & ~((3u << 4) | (3u << 6))) | (1u << 4) | (1u << 6);
  LPC_UART0->LCR = LCR_DLAB | 3; LPC_UART0->DLL = 6; LPC_UART0->DLM = 0; LPC_UART0->FDR = (12u << 4) | 1; LPC_UART0->LCR = 3; LPC_UART0->FCR = 7;
  puts_("\r\nPINFORGE-LPC1768-VALIDATION 1\r\n");

  lh("R1", "PCONP at entry", s_pconp);      lh("R2", "FLASHCFG at entry", s_flash);  lh("R3", "PLL0STAT at entry", s_pll);
  lh("R4", "SCS at entry", s_scs);          lh("R5", "CLKSRCSEL at entry", s_src);   lh("R6", "CCLKCFG at entry", s_cclk);
  lh("R7", "PCLKSEL0 at entry", s_p0);      lh("R8", "PCLKSEL1 at entry", s_p1);     lh("R9", "RSID at entry", s_rsid);
  lh("R10", "PINSEL0 at entry", s_pinsel0); lh("R11", "PINMODE0 at entry", s_pinmode0); lh("R12", "FIO0DIR at entry", s_fio0dir);
  lh("R13", "CPUID", *(volatile uint32_t *)0xE000ED00);
  NVIC_SetPriority(TIMER0_IRQn, 31); lh("R14", "NVIC priority readback of 31<<3", *(volatile uint8_t *)(0xE000E401));
  lh("U1", "UART0 FDR", LPC_UART0->FDR); lh("U2", "UART0 TER", LPC_UART0->TER); lh("U3", "UART0 IIR", LPC_UART0->IIR);

  /* ---- timers: how long is the period in CPU cycles? ---- */
  ld("T1", "Timer0 PCLK=CCLK/4 PR=0 MR0=999, 8 periods [cycles]", timer_period8(0, 999));
  ld("T2", "Timer0 PCLK=CCLK/4 PR=3 MR0=999, 8 periods [cycles]", timer_period8(3, 999));
  ld("T3", "Timer0 PCLK=CCLK/4 PR=0 MR0=0, 8 flags [cycles]", timer_period8(0, 0));
  LPC_SC->PCLKSEL0 = (LPC_SC->PCLKSEL0 & ~(3u << 2)) | (1u << 2);
  ld("T4", "Timer0 PCLK=CCLK PR=0 MR0=999, 8 periods [cycles]", timer_period8(0, 999));
  LPC_SC->PCLKSEL0 &= ~(3u << 2);
  { LPC_TIM0->MCR = 0; LPC_TIM0->TCR = 2; LPC_TIM0->TCR = 1; uint32_t t0 = cyc(); while (elapsed(t0) < 4000); LPC_TIM0->TCR = 0;
    ld("T5", "Timer0 TC after 4000 cycles (PR=0, PCLK=CCLK/4)", LPC_TIM0->TC); }

  /* ---- PLL0 from the internal RC: Fcco = 2 * 35 * 4 MHz / 1 = 280 MHz.  CCLKCFG = 3 gives 1 MHz while PLL0 is not connected and 70 MHz once it is
          (inside the reset FLASHCFG limit of 80 MHz). UART output would be garbled at the changed clock, so values are only collected here and printed afterwards. ---- */
  { uint32_t g = GUARD; while (!(LPC_UART0->LSR & LSR_TEMT) && --g) { } }   /* let the last printed line leave the UART: the clock changes below would garble it */
  /* ---- PLOCK edges for four PLL starts: Q1x first start after reset, Q2x re-enabled at once, Q3x after 20000 cycles off, Q4x after about 400000 cycles off.
     Q<case>1..5 = cycle of edge 1..5 after enable (edges alternate 0->1, 1->0, ...; 0 = none), Q<case>6 = number of edges in 20000 cycles (a first board lost the lock bit shortly after it had been seen) ---- */
  volatile uint32_t qe[4][6]; for (int c = 0; c < 4; c++) for (int i = 0; i < 6; i++) qe[c][i] = 0;
  for (int c = 0; c < 4; c++) {
    LPC_SC->PLL0CON = 0; feed();
    { uint32_t t0 = cyc(), w = c == 2 ? 20000u : c == 3 ? 400000u : 0u; if (w) { while (elapsed(t0) < 20000) { } if (c == 3) for (volatile int i = 0; i < 95000; i++); } }
    LPC_SC->CLKSRCSEL = 0; LPC_SC->PLL0CFG = 34; feed(); LPC_SC->PLL0CON = 1; uint32_t t1 = cyc(); feed();
    uint32_t prev = 0, now, n = 0;
    while ((now = elapsed(t1)) < 20000) { uint32_t q = (LPC_SC->PLL0STAT >> 26) & 1; if (q != prev) { if (n < 5) qe[c][n] = now; n++; prev = q; } }
    qe[c][5] = n; LPC_SC->PLL0CON = 0; feed();
  }
  uint32_t p1, p2, p3, p4, p5, p6, p7, p8;
  LPC_SC->CLKSRCSEL = 0; LPC_SC->PLL0CFG = 34; feed();
  { LPC_SC->PLL0CON = 1; uint32_t t0 = cyc(); feed(); p1 = LPC_SC->PLL0STAT;
    uint32_t g = GUARD; while (!(LPC_SC->PLL0STAT & PLL0STAT_PLOCK) && --g) { }
    p2 = g ? elapsed(t0) : 0xFFFFFFFF; p3 = LPC_SC->PLL0STAT; }
  LPC_SC->CCLKCFG = 3; LPC_SC->PLL0CON = 3; feed(); p4 = LPC_SC->PLL0STAT;         /* now running at 70 MHz */
  LPC_SC->PLL0CON = 1; feed(); p5 = LPC_SC->PLL0STAT;                              /* disconnect: back to 1 MHz */
  LPC_SC->PLL0CON = 0; feed(); p6 = LPC_SC->PLL0STAT;
  LPC_SC->PLL0CFG = 34; feed();                                                    /* connect requested in the same feed as enable (before lock) */
  LPC_SC->PLL0CON = 3; feed(); p7 = LPC_SC->PLL0STAT;
  { uint32_t t0 = cyc(); while (elapsed(t0) < 20000) { } }
  p8 = LPC_SC->PLL0STAT;
  LPC_SC->PLL0CON = 0; feed(); LPC_SC->CCLKCFG = 0;
  lh("P1", "PLL0STAT right after enabling", p1); ld("P2", "PLL0 lock time [CPU cycles at 4 MHz]", p2); lh("P3", "PLL0STAT locked", p3);
  lh("P4", "PLL0STAT after connect", p4); lh("P5", "PLL0STAT after disconnect", p5); lh("P6", "PLL0STAT after disable", p6);
  lh("P7", "PLL0STAT right after enable+connect in one feed", p7); lh("P8", "PLL0STAT 20000 cycles later", p8);
  /* ---- the lock bit read several times in a row right after it was first seen: tight (P13) and with a short gap between reads (P14). bit i = read i, free of flicker gives 63 ---- */
  for (int k = 0; k < 2; k++) {
    LPC_SC->PLL0CON = 0; feed(); LPC_SC->PLL0CFG = 34; feed(); LPC_SC->PLL0CON = 1; feed();
    uint32_t g = GUARD, a = 0; while (!((LPC_SC->PLL0STAT >> 26) & 1) && --g) { }
    for (int i = 0; i < 6; i++) { a |= ((LPC_SC->PLL0STAT >> 26) & 1u) << i; if (k) for (volatile int d = 0; d < 4; d++); }
    LPC_SC->PLL0CON = 0; feed();
    ld(k ? "P14" : "P13", k ? "6 PLOCK reads with a gap, right after first seen (bit i = read i)" : "6 PLOCK reads back to back, right after first seen (bit i = read i)", a);
  }
  /* ---- PLL0 lock bit over time: is PLOCK stable once it has been seen? (P3-P5 on a first board showed lock missing right after it was detected) ---- */
  { LPC_SC->PLL0CON = 0; feed(); LPC_SC->PLL0CFG = 34; feed(); LPC_SC->PLL0CON = 1; uint32_t t0 = cyc(); feed();
    uint32_t first1 = 0, first0 = 0, falls = 0, prev = 0, now;
    while ((now = elapsed(t0)) < 20000) { uint32_t q = (LPC_SC->PLL0STAT >> 26) & 1; if (q && !prev && !first1) first1 = now; if (!q && prev) { falls++; if (!first0) first0 = now; } prev = q; }
    LPC_SC->PLL0CON = 0; feed();
    ld("P9", "PLOCK first read as 1 after enable [cycles, 0 = never]", first1); ld("P10", "PLOCK 1->0 drops seen in 20000 cycles", falls);
    ld("P11", "PLOCK level after 20000 cycles", prev); ld("P12", "PLOCK first drop after being 1 [cycles, 0 = none]", first0); }

  for (int c = 0; c < 4; c++) for (int i = 0; i < 6; i++) { char id[4] = { 'Q', (char)('1' + c), (char)('1' + i), 0 };
    ld(id, i < 5 ? "PLOCK edge (cycles after enable, 0 = none)" : "PLOCK edges seen in 20000 cycles", qe[c][i]); }
  /* ---- GPIO input levels of a floating pin ---- */
  { LPC_GPIO_TypeDef *g = GP[VP_PORT]; int sh = (VP_PIN & 15) * 2; volatile uint32_t *m = &PM[VP_PORT * 2 + (VP_PIN >> 4)]; uint32_t old = *m;
    g->FIODIR &= ~(1u << VP_PIN);
    *m = (old & ~(3u << sh)) | (0u << sh); ld("G1", "floating pin, pull-up mode", (g->FIOPIN >> VP_PIN) & 1);
    *m = (old & ~(3u << sh)) | (3u << sh); ld("G2", "floating pin, pull-down mode", (g->FIOPIN >> VP_PIN) & 1);
    *m = (old & ~(3u << sh)) | (2u << sh); for (volatile int i = 0; i < 2000; i++); ld("G3", "floating pin, no pull (read after a short wait)", (g->FIOPIN >> VP_PIN) & 1);
    *m = old; }
  /* ---- which Port 2 pins (bit n = P2.n, 14 pins) are driven by something on the board? a free pin reads 1 / 0 / 0 here ---- */
  { volatile uint32_t *m = &PM[VP_PORT * 2]; uint32_t old = *m, od = LPC_GPIO2->FIODIR, r[3]; const uint32_t md[3] = { 0u, 0x0FFFFFFFu, 0x0AAAAAAAu };
    LPC_GPIO2->FIODIR &= ~0x3FFFu;
    for (int k = 0; k < 3; k++) { *m = (old & ~0x0FFFFFFFu) | md[k]; for (volatile int i = 0; i < 2000; i++); r[k] = LPC_GPIO2->FIOPIN & 0x3FFF; }
    *m = old; LPC_GPIO2->FIODIR = od;
    lh("G7", "P2.0-P2.13 read with pull-up (bit n = P2.n)", r[0]); lh("G8", "P2.0-P2.13 read with pull-down", r[1]); lh("G9", "P2.0-P2.13 read with no pull", r[2]); }
  /* ---- can P2.11-P2.13 be driven? each pin set high / low as an output, read back after a wait (bit n = P2.n) ---- */
  { uint32_t hi = 0, lo = 0, od = LPC_GPIO2->FIODIR; LPC_GPIO2->FIOMASK = 0;
    for (int k = 11; k <= 13; k++) { LPC_GPIO2->FIODIR |= 1u << k; LPC_GPIO2->FIOSET = 1u << k; for (volatile int i = 0; i < 2000; i++); hi |= ((LPC_GPIO2->FIOPIN >> k) & 1u) << k;
      LPC_GPIO2->FIOCLR = 1u << k; for (volatile int i = 0; i < 2000; i++); lo |= ((LPC_GPIO2->FIOPIN >> k) & 1u) << k; LPC_GPIO2->FIODIR = od; }
    lh("G10", "P2.11-P2.13 each driven high, read after a wait", hi); lh("G11", "P2.11-P2.13 each driven low, read after a wait", lo); }
  /* ---- how many back-to-back FIOPIN reads after FIOSET / FIOCLR until the new level shows (1 = at once; a first board read the old level straight after FIOSET) ---- */
  { LPC_GPIO_TypeDef *g = GP[VP_PORT]; uint32_t bit = 1u << VP_PIN, n1 = 0, n0 = 0; g->FIOMASK = 0; g->FIODIR |= bit; g->FIOCLR = bit; for (volatile int i = 0; i < 2000; i++);
    g->FIOSET = bit; while (n1 < 40 && !(g->FIOPIN & bit)) n1++;
    for (volatile int i = 0; i < 2000; i++);
    g->FIOCLR = bit; while (n0 < 40 && (g->FIOPIN & bit)) n0++;
    g->FIODIR &= ~bit; ld("G12", "FIOPIN reads (back to back) until the pin reads 1 after FIOSET, extra reads needed", n1); ld("G13", "FIOPIN reads until the pin reads 0 after FIOCLR, extra reads needed", n0); }
  /* ---- GPIO output latch / mask ---- */
  { LPC_GPIO_TypeDef *g = GP[VP_PORT]; g->FIOMASK = 0; g->FIODIR |= 1u << VP_PIN; g->FIOSET = 1u << VP_PIN; uint32_t a = (g->FIOPIN >> VP_PIN) & 1;
    g->FIOMASK = 1u << VP_PIN; uint32_t b = (g->FIOPIN >> VP_PIN) & 1; g->FIOCLR = 1u << VP_PIN; g->FIOMASK = 0; uint32_t c = (g->FIOSET >> VP_PIN) & 1;
    g->FIOCLR = 1u << VP_PIN; g->FIODIR &= ~(1u << VP_PIN);
    ld("G4", "FIOPIN after FIOSET (unmasked)", a); ld("G5", "FIOPIN of a masked pin", b); ld("G6", "FIOSET readback after masked FIOCLR (latch kept)", c); }

  /* ---- PWM1 (P2.0 = PWM1.1, P2.4 = PWM1.5) and the Timer2 match output MAT2.0 (P0.6) ---- */
  { uint32_t ps4 = LPC_PINCON->PINSEL4, ps0 = LPC_PINCON->PINSEL0, pconp = LPC_SC->PCONP; LPC_GPIO_TypeDef *g2 = LPC_GPIO2, *g0 = LPC_GPIO0;
    LPC_PINCON->PINSEL4 = (ps4 & ~0x303u) | 0x101u;
    /* W1: the counter is held in reset (TCR = 2) while the match registers and LER are written, then released: the usual start */
    LPC_PWM1->TCR = 2; LPC_PWM1->PR = 0; LPC_PWM1->MCR = 2; LPC_PWM1->MR0 = 99; LPC_PWM1->MR1 = 30; LPC_PWM1->LER = 3; LPC_PWM1->PCR = 1u << 9; LPC_PWM1->TCR = 9;
    for (volatile int i = 0; i < 300; i++) { } uint32_t w1 = LPC_PWM1->MR1;
    /* W2: reset pulse first (TCR = 2 then 0), the writes and LER afterwards, then the counter is enabled without another reset */
    LPC_PWM1->TCR = 0; LPC_PWM1->TCR = 2; LPC_PWM1->TCR = 0; LPC_PWM1->MR0 = 0; LPC_PWM1->MR1 = 0; LPC_PWM1->LER = 0; LPC_PWM1->TCR = 2; LPC_PWM1->TCR = 0;
    LPC_PWM1->MR0 = 99; LPC_PWM1->MR1 = 30; LPC_PWM1->LER = 3; LPC_PWM1->TCR = 9;
    for (volatile int i = 0; i < 300; i++) { } uint32_t w2 = LPC_PWM1->MR1, w2b = LPC_PWM1->MR0;
    /* W3 / W4: a running counter takes a new MR1 only after LER and at the end of the cycle */
    LPC_PWM1->MR1 = 60; LPC_PWM1->LER = 2; uint32_t w3 = LPC_PWM1->MR1; for (volatile int i = 0; i < 300; i++) { } uint32_t w4 = LPC_PWM1->MR1;
    LPC_PWM1->MR1 = 77; uint32_t w12 = LPC_PWM1->MR1;   /* no LER: does the read-back show the written value (77) or the live one (60)? */
    /* W5-W8: 1 kHz, MR1 = 250 on P2.0, double edge MR4 = 200 .. MR5 = 700 on P2.4, PCLK = CCLK/4 */
    LPC_PWM1->TCR = 2; LPC_PWM1->PR = 0; LPC_PWM1->MR0 = 999; LPC_PWM1->MR1 = 250; LPC_PWM1->MR4 = 200; LPC_PWM1->MR5 = 700; LPC_PWM1->LER = 0x33;
    LPC_PWM1->PCR = (1u << 9) | (1u << 13) | (1u << 5);
    wait_lvl(g2, 1, 0); uint32_t t0 = cyc(); LPC_PWM1->TCR = 9; wait_lvl(g2, 1, 1); uint32_t w13 = elapsed(t0);   /* from enabling the counter to the first rising edge: about 0 = high at once, about 4000 = the first cycle is low */
    wait_lvl(g2, 1, 0); wait_lvl(g2, 1, 1); t0 = cyc(); wait_lvl(g2, 1, 0); uint32_t hi = elapsed(t0); wait_lvl(g2, 1, 1); uint32_t per = elapsed(t0);
    wait_lvl(g2, 1, 0); wait_lvl(g2, 1, 1); t0 = cyc(); wait_lvl(g2, 16, 1); uint32_t da = elapsed(t0); wait_lvl(g2, 16, 0); uint32_t db = elapsed(t0);
    /* W9: MR1 = MR0 = 99, one tick = 100 PCLK: how long is the output low per cycle (per mille of the samples; 10 = one tick low, 0 = never low) */
    LPC_PWM1->TCR = 2; LPC_PWM1->PR = 99; LPC_PWM1->MR0 = 99; LPC_PWM1->MR1 = 99; LPC_PWM1->LER = 3; LPC_PWM1->PCR = 1u << 9; LPC_PWM1->TCR = 9;
    uint32_t lo = 0, tot = 0; t0 = cyc(); while (elapsed(t0) < 120000) { if (!(g2->FIOPIN & 1)) lo++; tot++; }
    /* X: every edge of PWM1.1 after enabling the counter (cycles since TCR = 9, 0 = none; X<case>6 = number of edges). Cases: 1 MR1 = MR0 = 99 at PR = 99, 2 MR1 = 98, 3 MR1 = 100, 4 MR1 = MR0 at PR = 0.
       Needed to find out why W9 was low for exactly a third of three periods. */
    volatile uint32_t xe[4][6]; for (int c = 0; c < 4; c++) for (int i = 0; i < 6; i++) xe[c][i] = 0;
    for (int c = 0; c < 4; c++) {
      LPC_PWM1->TCR = 2; LPC_PWM1->PR = c < 3 ? 99u : 0u; LPC_PWM1->MR0 = 99; LPC_PWM1->MR1 = c == 1 ? 98u : c == 2 ? 100u : 99u; LPC_PWM1->LER = 3; LPC_PWM1->PCR = 1u << 9;
      wait_lvl(g2, 1, 0); uint32_t ts = cyc(), now, n = 0, prev = 0; LPC_PWM1->TCR = 9;
      while ((now = elapsed(ts)) < (c < 3 ? 130000u : 3000u)) { uint32_t q = g2->FIOPIN & 1; if (q != prev) { if (n < 5) xe[c][n] = now; n++; prev = q; } }
      xe[c][5] = n; }
    /* V: the W9 case traced edge by edge. Before every case the counter runs PR = 0, MR0 = 999, MR1 = 250 for 14000 cycles (the state W5-W8 leave), then it is
       reconfigured to PR = 99, MR0 = MR1 = 99 and started: V1 at once, V2 after waiting for a low pin, V3 after about 1000 cycles, V4 after about 40000 cycles.
       V<case>1-5 = cycle of each edge after TCR = 9 (0 = none), V<case>6 = number of edges, Y<case> = pin level just before TCR = 9. */
    volatile uint32_t ve[4][6]; uint32_t yl[4]; for (int c = 0; c < 4; c++) { yl[c] = 0; for (int i = 0; i < 6; i++) ve[c][i] = 0; }
    for (int c = 0; c < 4; c++) {
      LPC_PWM1->TCR = 2; LPC_PWM1->PR = 0; LPC_PWM1->MR0 = 999; LPC_PWM1->MR1 = 250; LPC_PWM1->LER = 3; LPC_PWM1->PCR = 1u << 9; LPC_PWM1->TCR = 9;
      { uint32_t tp = cyc(); while (elapsed(tp) < 14000) { } }
      LPC_PWM1->TCR = 2; LPC_PWM1->PR = 99; LPC_PWM1->MR0 = 99; LPC_PWM1->MR1 = 99; LPC_PWM1->LER = 3; LPC_PWM1->PCR = 1u << 9;
      if (c == 1) wait_lvl(g2, 1, 0); else if (c == 2) { for (volatile int i = 0; i < 100; i++) { } } else if (c == 3) { for (volatile int i = 0; i < 4000; i++) { } }
      uint32_t prev = g2->FIOPIN & 1, now, n = 0, ts = cyc(); yl[c] = prev; LPC_PWM1->TCR = 9;
      while ((now = elapsed(ts)) < 130000u) { uint32_t q = g2->FIOPIN & 1; if (q != prev) { if (n < 5) ve[c][n] = now; n++; prev = q; } }
      ve[c][5] = n; }
    LPC_PWM1->TCR = 2; LPC_PWM1->PCR = 0; LPC_PWM1->PR = 0; LPC_PWM1->TCR = 0; LPC_PINCON->PINSEL4 = ps4;
    /* W10: Timer2 toggles MAT2.0 on every MR0 match (1000 ticks = 4000 cycles between edges) */
    LPC_SC->PCONP |= 1u << 22; LPC_PINCON->PINSEL0 = (ps0 & ~(3u << 12)) | (3u << 12);
    LPC_TIM2->TCR = 2; LPC_TIM2->PR = 0; LPC_TIM2->MR0 = 999; LPC_TIM2->MCR = 2; LPC_TIM2->EMR = 3u << 4; LPC_TIM2->TCR = 1;
    int l = (g0->FIOPIN >> 6) & 1; wait_lvl(g0, 1u << 6, !l); t0 = cyc(); wait_lvl(g0, 1u << 6, l); uint32_t me = elapsed(t0);
    LPC_TIM2->TCR = 0; LPC_TIM2->EMR = 0; LPC_PINCON->PINSEL0 = ps0; LPC_SC->PCONP = pconp;
    ld("W1", "MR1 after a start with the counter held in reset while MR1 = 30 and LER were written (30 = taken over)", w1);
    ld("W2", "MR1 after writing MR1 = 30 and LER = 3 after the reset pulse, then enabling the counter without another reset", w2);
    ld("W11", "MR0 in the same test as W2 (99 = taken over)", w2b);
    ld("W3", "MR1 read right after writing 60 and LER = 2 on a running counter (a first board gave 60)", w3);
    ld("W4", "MR1 read after a few periods (60 = taken over)", w4);
    ld("W12", "MR1 read back right after writing 77 without LER (77 = the written value, 60 = the live one)", w12);
    ld("W13", "PWM1.1: cycles from enabling the counter to the first rising edge (about 4000 = first cycle low)", w13);
    for (int c = 0; c < 4; c++) for (int i = 0; i < 6; i++) { char id[4] = { 'X', (char)('1' + c), (char)('1' + i), 0 };
      ld(id, i < 5 ? "PWM1.1 edge (cycles after enabling, 0 = none)" : "PWM1.1 edges seen", xe[c][i]); }
    for (int c = 0; c < 4; c++) { char yid[3] = { 'Y', (char)('1' + c), 0 }; ld(yid, "pin level just before enabling the counter", yl[c]);
      for (int i = 0; i < 6; i++) { char id[4] = { 'V', (char)('1' + c), (char)('1' + i), 0 }; ld(id, i < 5 ? "W9 case: PWM1.1 edge (cycles after enabling, 0 = none)" : "W9 case: edges seen", ve[c][i]); } }
    ld("W5", "PWM1.1 period, MR0 = 999 at PCLK = CCLK/4 [cycles]", per); ld("W6", "PWM1.1 high time, MR1 = 250 [cycles]", hi);
    ld("W7", "PWM1.5 double edge: rising edge after the PWM1.1 rising edge, MR4 = 200 [cycles]", da); ld("W8", "PWM1.5 double edge: falling edge after the PWM1.1 rising edge, MR5 = 700 [cycles]", db);
    ld("W9", "MR1 = MR0: time the output is low [per mille of the samples]", tot ? lo * 1000 / tot : 0);
    ld("W10", "MAT2.0 toggle on MR0 match: time between edges [cycles]", me); }

  ssp_tests();
  dma_tests();

  /* ---- UART transmitter status ---- */
  { { uint32_t g = GUARD; while (!(LPC_UART0->LSR & LSR_TEMT) && --g) { } }
    LPC_UART0->THR = 'x'; LPC_UART0->THR = 'y'; uint32_t l1 = LPC_UART0->LSR;
    { uint32_t g = GUARD; while (!(LPC_UART0->LSR & LSR_TEMT) && --g) { } }
    uint32_t l2 = LPC_UART0->LSR;
    puts_("\r\n");
    lh("U4", "LSR right after two THR writes", l1); lh("U5", "LSR when idle", l2); }
#ifdef TRY_UNPOWERED
  LPC_SC->PCONP &= ~PCONP_PCUART2; LPC_UART2->LCR = 3; lh("X1", "UART2 LCR written 3 while PCONP bit 24 = 0, read back", LPC_UART2->LCR);
#endif
  puts_("END\r\n");
  for (;;);
}

static void ssp_drain(void) { uint32_t g = 64; while ((LPC_SSP0->SR & SSP_SR_RNE) && --g) (void)LPC_SSP0->DR; }
static void ssp_idle(void) { uint32_t g = GUARD; while ((LPC_SSP0->SR & SSP_SR_BSY) && --g) { } }

static void __attribute__((noinline)) ssp_tests(void) {
  /* ---- SSP0 (SPI): reset values, then everything in loopback mode (CR1.LBM = 1), so no wiring is needed. S lines must match exactly, Z lines are cycle counts (within 24 cycles).
          The SCK0 / SSEL0 pin lines (S30-S32, Z4-Z9) read P0.15 / P0.16 with their SSP function selected: if your board drives these pins from something else they will differ. ---- */
  { LPC_SSP_TypeDef *s = LPC_SSP0; uint32_t g, t0, i;
    lh("S1", "SSP0 CR0 at entry", s->CR0); lh("S2", "SSP0 CR1 at entry", s->CR1); lh("S3", "SSP0 SR at entry", s->SR); lh("S4", "SSP0 CPSR at entry", s->CPSR);
    lh("S5", "SSP0 IMSC at entry", s->IMSC); lh("S6", "SSP0 RIS at entry", s->RIS); lh("S7", "SSP0 MIS at entry", s->MIS); lh("S8", "SSP0 DMACR at entry", s->DMACR);
    LPC_SC->PCONP |= PCONP_PCSSP0;
    s->CPSR = 3; lh("S9", "CPSR read back after writing 3", s->CPSR); s->CPSR = 0; lh("S10", "CPSR read back after writing 0", s->CPSR); s->CPSR = 255; lh("S11", "CPSR read back after writing 255", s->CPSR);
    s->CR0 = 7; s->CPSR = 2; s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE;
    lh("S12", "SR right after enabling (loopback, 8 bit, SCK = PCLK/2)", s->SR); lh("S13", "RIS with nothing sent (bit 3 = TX FIFO half empty)", s->RIS); lh("S14", "DR read with an empty RX FIFO", s->DR);
    { t0 = cyc(); s->DR = 0xA5; g = GUARD; while (!(s->SR & SSP_SR_BSY) && --g) { } uint32_t z1 = elapsed(t0); ssp_idle(); uint32_t z2 = elapsed(t0);
      ld("Z1", "cycles from the DR write until SR.BSY reads 1", z1); ld("Z2", "cycles from the DR write until SR.BSY reads 0 (one 8 bit frame at SCK = PCLK/2)", z2); }
    lh("S15", "SR when the frame is done (RNE set, BSY clear?)", s->SR); lh("S16", "DR after sending 0xA5 in loopback", s->DR);
    s->CR1 = SSP_CR1_LBM; s->CR0 = 3; s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE; s->DR = 0xFF; ssp_idle(); lh("S17", "DR after sending 0xFF with DSS = 3 (4 bit frame)", s->DR);
    s->CR1 = SSP_CR1_LBM; s->CR0 = 15; s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE; s->DR = 0xBEEF; ssp_idle(); lh("S18", "DR after sending 0xBEEF with DSS = 15 (16 bit frame)", s->DR);
    s->CR1 = SSP_CR1_LBM; s->CR0 = 7; s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE; s->DR = 0x1A5; ssp_idle(); lh("S19", "DR after writing 0x1A5 with DSS = 7 (is bit 8 dropped?)", s->DR);
    ssp_drain(); s->ICR = 3;
    for (i = 0; i < 9; i++) { g = GUARD; while (!(s->SR & SSP_SR_TNF) && --g) { } s->DR = 0x11 + i; }
    ssp_idle(); lh("S20", "RIS after 9 frames without reading the RX FIFO (bit 0 = receive overrun)", s->RIS);
    { uint32_t w1 = 0, w2 = 0;
      for (i = 0; i < 4; i++) w1 = (w1 << 8) | (s->DR & 255);
      for (i = 0; i < 4; i++) w2 = (w2 << 8) | (s->DR & 255);
      lh("S21", "the first four DR reads after the overrun (0x11 12 13 14 = the first frames were kept)", w1); lh("S22", "the next four DR reads", w2); }
    lh("S23", "SR after reading 8 values (RNE = 0 means no ninth frame was kept)", s->SR); lh("S24", "a ninth DR read", s->DR);
    s->ICR = 3; ssp_drain();
    { uint32_t m = 0; for (i = 0; i < 5; i++) { s->DR = 0x40 + i; ssp_idle(); m |= ((s->RIS >> 2) & 1) << i; } lh("S25", "RXRIS after 1..5 unread frames (bit n = after n+1 frames; half full = 4)", m); }
    ssp_drain(); s->ICR = 3;
    { t0 = cyc(); s->DR = 0x77; g = GUARD; while (!(s->RIS & 2) && --g) { } uint32_t z3 = elapsed(t0), r26 = s->RIS;
      ld("Z3", "cycles from the DR write until RIS.RTRIS (receive timeout, 32 bit times after the frame)", z3); lh("S26", "RIS at that moment", r26); }
    ssp_drain(); s->ICR = 3; lh("S27", "RIS after reading DR and writing ICR = 3 (TXRIS stays)", s->RIS);
    s->IMSC = 0xF; lh("S28", "IMSC read back after writing 0xF", s->IMSC); lh("S29", "MIS with IMSC = 0xF and an empty TX FIFO", s->MIS); s->IMSC = 0;
    s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE | SSP_CR1_MS; lh("S33", "CR1 read back after writing MS while SSE = 1 (MS only writable while SSE = 0)", s->CR1);
    s->CR1 = 0; s->CR1 = SSP_CR1_MS; lh("S34", "CR1 read back after writing MS while SSE = 0", s->CR1); s->CR1 = 0;
    { uint32_t ps0 = LPC_PINCON->PINSEL0, ps1 = LPC_PINCON->PINSEL1; LPC_GPIO_TypeDef *g0 = LPC_GPIO0;
      LPC_PINCON->PINSEL0 = (ps0 & ~(3u << 30)) | (2u << 30); LPC_PINCON->PINSEL1 = (ps1 & ~3u) | 2u;              /* P0.15 = SCK0, P0.16 = SSEL0 */
      s->CR1 = 0; s->CR0 = 7; s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE; lh("S30", "P0.15 (SCK0) level when idle, CPOL = 0", (g0->FIOPIN >> 15) & 1);
      s->CR1 = 0; s->CR0 = 7 | (1u << 6); s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE; lh("S31", "P0.15 (SCK0) level when idle, CPOL = 1", (g0->FIOPIN >> 15) & 1); lh("S32", "P0.16 (SSEL0) level when idle", (g0->FIOPIN >> 16) & 1);
      s->CR1 = 0; s->CR0 = 7; s->CPSR = 100; s->CR1 = SSP_CR1_LBM | SSP_CR1_SSE;                                     /* slow: one bit = 400 CPU cycles */
      { uint32_t z4, z5, z6, z7, z8, z9, z10;
        t0 = cyc(); s->DR = 0x3C; z4 = wait_lvl(g0, 1u << 16, 0) ? elapsed(t0) : 0; z5 = wait_lvl(g0, 1u << 16, 1) ? elapsed(t0) : 0;
        ssp_idle(); z6 = elapsed(t0); g = GUARD; while (!(s->SR & SSP_SR_RNE) && --g) { } z7 = elapsed(t0); ssp_drain();
        t0 = cyc(); s->DR = 0x3C; s->DR = 0xC3; wait_lvl(g0, 1u << 16, 0); z8 = wait_lvl(g0, 1u << 16, 1) ? elapsed(t0) : 0;
        z9 = wait_lvl(g0, 1u << 16, 0) ? elapsed(t0) : 0; z10 = (z9 && wait_lvl(g0, 1u << 16, 1)) ? elapsed(t0) : 0; ssp_idle(); ssp_drain();
        ld("Z4", "cycles from the DR write until P0.16 (SSEL0) reads low (slow clock: 400 cycles per bit)", z4); ld("Z5", "cycles from the DR write until SSEL0 is high again (one 8 bit frame)", z5);
        ld("Z6", "cycles from the DR write until SR.BSY reads 0", z6); ld("Z7", "cycles from the DR write until SR.RNE reads 1", z7);
        ld("Z8", "two back-to-back frames: cycles until SSEL0 first goes high (end of frame 1; about 3600 if SSEL pulses high between frames, about 7200 if it stays low; 0 = never)", z8); ld("Z9", "two back-to-back frames: cycles until SSEL0 falls again (start of frame 2; 0 = it never fell again, SSEL stayed low between the frames)", z9);
        ld("Z10", "two back-to-back frames: cycles until SSEL0 is high again (end of frame 2; 0 = not measured because SSEL never fell)", z10); }
      s->CR1 = 0; s->CPSR = 2; s->CR0 = 0; LPC_PINCON->PINSEL0 = ps0; LPC_PINCON->PINSEL1 = ps1; } }
}

static uint32_t dsrc[256], ddst[256];
static DMA_LLI_Type dl[3] __attribute__((aligned(16)));
static const uint32_t dflash[16] = {0x11111111,0x22222222,0x33333333,0x44444444,0x55555555,0x66666666,0x77777777,0x88888888,0x99999999,0xAAAAAAAA,0xBBBBBBBB,0xCCCCCCCC,0xDDDDDDDD,0xEEEEEEEE,0x12345678,0x9ABCDEF0};
#define DCTL(n, sb, db, sw, dw, fl) (DMA_CTRL_SIZE(n) | DMA_CTRL_SBSIZE(sb) | DMA_CTRL_DBSIZE(db) | DMA_CTRL_SWIDTH(sw) | DMA_CTRL_DWIDTH(dw) | (fl))
/* run channel 0 until it disables itself (or GUARD polls); returns the CPU cycles from the Config write to that moment */
static uint32_t dma_run(uint32_t src, uint32_t dst, uint32_t ctl, uint32_t cfg) {
    LPC_GPDMA->DMACIntTCClear = 0xFF; LPC_GPDMA->DMACIntErrClr = 0xFF;
    LPC_GPDMACH0->DMACCSrcAddr = src; LPC_GPDMACH0->DMACCDestAddr = dst; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = ctl;
    uint32_t t0 = cyc(); LPC_GPDMACH0->DMACCConfig = cfg | 1; uint32_t g = GUARD;
    while ((LPC_GPDMA->DMACEnbldChns & 1) && --g) { }
    uint32_t e = elapsed(t0); return g ? e : 0xFFFFFFFFu;
}
static void dma_clear(void) { for (int i = 0; i < 256; i++) ddst[i] = 0; }
static void __attribute__((noinline)) dma_tests(void) {
    lh("D1", "PCONP bit 29 (PCGPDMA) at entry (the GPDMA is off after reset)", (LPC_SC->PCONP >> 29) & 1);
    LPC_SC->PCONP |= PCONP_PCGPDMA;
    lh("D2", "DMACIntStat after power-up", LPC_GPDMA->DMACIntStat); lh("D3", "DMACRawIntTCStat", LPC_GPDMA->DMACRawIntTCStat); lh("D4", "DMACRawIntErrStat", LPC_GPDMA->DMACRawIntErrStat);
    lh("D5", "DMACEnbldChns", LPC_GPDMA->DMACEnbldChns); lh("D6", "DMACConfig", LPC_GPDMA->DMACConfig); lh("D7", "DMACSync", LPC_GPDMA->DMACSync); lh("D8", "DMACSoftBReq", LPC_GPDMA->DMACSoftBReq);
    lh("D9", "channel 0 SrcAddr at reset", LPC_GPDMACH0->DMACCSrcAddr); lh("D10", "channel 0 DestAddr at reset", LPC_GPDMACH0->DMACCDestAddr); lh("D11", "channel 0 LLI at reset", LPC_GPDMACH0->DMACCLLI);
    lh("D12", "channel 0 Control at reset", LPC_GPDMACH0->DMACCControl); lh("D13", "channel 0 Config at reset", LPC_GPDMACH0->DMACCConfig);
    LPC_GPDMACH0->DMACCSrcAddr = 0xFFFFFFFF; lh("D14", "SrcAddr read back after writing 0xFFFFFFFF", LPC_GPDMACH0->DMACCSrcAddr);
    LPC_GPDMACH0->DMACCDestAddr = 0xFFFFFFFF; lh("D15", "DestAddr read back after writing 0xFFFFFFFF", LPC_GPDMACH0->DMACCDestAddr);
    LPC_GPDMACH0->DMACCLLI = 0xFFFFFFFF; lh("D16", "LLI read back after writing 0xFFFFFFFF (model: all bits kept)", LPC_GPDMACH0->DMACCLLI);
    LPC_GPDMACH0->DMACCControl = 0xFFFFFFFF; lh("D17", "Control read back after writing 0xFFFFFFFF", LPC_GPDMACH0->DMACCControl);
    LPC_GPDMACH0->DMACCConfig = 0xFFFFFFFE; lh("D18", "Config read back after writing 0xFFFFFFFE (E = 0; the active bit 17 is read only; model: 0x5FFFE)", LPC_GPDMACH0->DMACCConfig);
    LPC_GPDMACH0->DMACCConfig = 0; LPC_GPDMACH0->DMACCSrcAddr = 0; LPC_GPDMACH0->DMACCDestAddr = 0; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = 0;
    LPC_GPDMA->DMACConfig = 0xFFFFFFFF; lh("D19", "DMACConfig read back after writing 0xFFFFFFFF (UM10360: only E and M exist, bits 31:2 reserved; model 0x3)", LPC_GPDMA->DMACConfig);
    LPC_GPDMA->DMACSync = 0xFFFFFFFF; lh("D20", "DMACSync read back after writing 0xFFFFFFFF (model 0xFFFF)", LPC_GPDMA->DMACSync); LPC_GPDMA->DMACSync = 0;
    LPC_SC->DMAREQSEL = 0xFFFFFFFF; lh("D21", "SC.DMAREQSEL read back after writing 0xFFFFFFFF (model 0xFF)", LPC_SC->DMAREQSEL); LPC_SC->DMAREQSEL = 0;
    LPC_GPDMA->DMACConfig = DMA_CONFIG_E;

    for (int i = 0; i < 256; i++) dsrc[i] = 0x01010101u * ((i % 255) + 1);
    /* ---- memory to memory: timing (cycles from the Config write until the channel disables itself) and results */
    dma_clear(); ld("E1", "16 words RAM -> RAM, bursts of 4 (Control.I = 1, ITC mask = 0) [cycles]", dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(16, 1, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI | DMA_CTRL_I), 0));
    lh("D22", "the last copied word ddst[15] (0x10101010)", ddst[15]); lh("D23", "SrcAddr after the transfer minus the start (model: +64)", LPC_GPDMACH0->DMACCSrcAddr - (uint32_t)dsrc);
    lh("D24", "DestAddr after the transfer minus the start", LPC_GPDMACH0->DMACCDestAddr - (uint32_t)ddst); lh("D25", "Control after the transfer: TransferSize [11:0] reads back as", LPC_GPDMACH0->DMACCControl & 0xFFF);
    lh("D26", "Config after the transfer (E should be 0)", LPC_GPDMACH0->DMACCConfig); lh("D27", "DMACEnbldChns after", LPC_GPDMA->DMACEnbldChns); lh("D28", "DMACRawIntTCStat (Control.I = 1)", LPC_GPDMA->DMACRawIntTCStat);
    lh("D29", "DMACIntTCStat with the mask ITC = 0 and Control.I = 1 (model: 0, the raw flag D28 is set but the masked status is not)", LPC_GPDMA->DMACIntTCStat);
    dma_clear(); dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(4, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), DMA_CFG_ITC); lh("D30", "DMACRawIntTCStat with Control.I = 0 (model: 0, no terminal count at all)", LPC_GPDMA->DMACRawIntTCStat);
    dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(4, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI | DMA_CTRL_I), DMA_CFG_ITC); lh("D31", "DMACIntTCStat with the mask ITC = 1 and I = 1", LPC_GPDMA->DMACIntTCStat); LPC_GPDMA->DMACIntTCClear = 0xFF;
    dma_clear(); ld("E2", "256 words RAM -> RAM, bursts of 16 [cycles]", dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(256, 3, 3, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0));
    dma_clear(); ld("E3", "256 words RAM -> RAM, single transfers (burst size 1) [cycles]", dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(256, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0));
    dma_clear(); ld("E4", "256 words RAM -> RAM, one burst of 256 [cycles]", dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(256, 7, 7, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0));
    dma_clear(); ld("E5", "16 words flash -> RAM, bursts of 4 [cycles]", dma_run((uint32_t)dflash, (uint32_t)ddst, DCTL(16, 1, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0)); lh("D32", "ddst[15] after the flash copy (0x9ABCDEF0)", ddst[15]);
    ld("E6", "16 words RAM -> AHB SRAM 0x2007C000, bursts of 4 [cycles]", dma_run((uint32_t)dsrc, 0x2007C000u, DCTL(16, 1, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0)); lh("D33", "the AHB SRAM word 15 (0x10101010)", *(volatile uint32_t *)(0x2007C000u + 60));
    dma_clear(); ld("E7", "64 bytes RAM -> RAM, 8 bit transfers, bursts of 4 [cycles]", dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(64, 1, 1, 0, 0, DMA_CTRL_SI | DMA_CTRL_DI), 0));
    /* ---- widths and address increments */
    dsrc[0] = 0x14131211; dsrc[1] = 0xAABBCCDD;
    dma_clear(); { uint8_t *b = (uint8_t *)dsrc; (void)b; } for (int i = 0; i < 4; i++) ((volatile uint8_t *)dsrc)[8 + i] = 0x11 + i;
    dma_run((uint32_t)dsrc + 8, (uint32_t)ddst, DCTL(4, 0, 0, 0, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0); lh("D34", "four bytes 11 12 13 14 -> one word (8 bit -> 32 bit packing; model: 0x14131211)", ddst[0]);
    dma_clear(); dma_run((uint32_t)&dsrc[1], (uint32_t)ddst, DCTL(1, 0, 0, 2, 0, DMA_CTRL_SI | DMA_CTRL_DI), 0); lh("D35", "one 32 bit source transfer -> 8 bit destination (unpacked into four byte writes; ddst[0] afterwards, model 0xAABBCCDD)", ddst[0]);
    dma_clear(); dma_run((uint32_t)&dsrc[1], (uint32_t)ddst, DCTL(1, 0, 0, 2, 1, DMA_CTRL_SI | DMA_CTRL_DI), 0); lh("D36", "one 32 bit source transfer -> 16 bit destination (two half word writes; ddst[0] afterwards, model 0xAABBCCDD)", ddst[0]);
    dma_clear(); dma_run((uint32_t)&dsrc[1], (uint32_t)ddst, DCTL(4, 0, 0, 2, 2, DMA_CTRL_DI), 0); lh("D37", "SI = 0, DI = 1: word 3 of the destination (model 0xAABBCCDD)", ddst[3]);
    dma_clear(); dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(4, 0, 0, 2, 2, DMA_CTRL_SI), 0); lh("D38", "SI = 1, DI = 0: the destination word (the last source word wins: 0x04040404)", ddst[0]);
    /* ---- errors: the channel is disabled, RawIntErrStat is set, nothing hangs */
    { uint32_t e = dma_run((uint32_t)dsrc, 0x60000000u, DCTL(4, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), DMA_CFG_IE); ld("E8", "cycles until a write to the unmapped 0x60000000 stops the channel", e);
      lh("D39", "DMACRawIntErrStat after it (model 0x1)", LPC_GPDMA->DMACRawIntErrStat); lh("D40", "DMACIntErrStat (IE = 1)", LPC_GPDMA->DMACIntErrStat); lh("D41", "DMACEnbldChns after it (channel disabled?)", LPC_GPDMA->DMACEnbldChns); lh("D42", "Config after it", LPC_GPDMACH0->DMACCConfig); }
    LPC_GPDMA->DMACIntErrClr = 0xFF;
    dma_run((uint32_t)dsrc, 0x00001000u, DCTL(1, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0); lh("D43", "RawIntErrStat after a write to flash (model 0x1)", LPC_GPDMA->DMACRawIntErrStat); LPC_GPDMA->DMACIntErrClr = 0xFF;
    dma_run(0xE000E100u, (uint32_t)ddst, DCTL(1, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0); lh("D44", "RawIntErrStat after a read of the NVIC 0xE000E100 (System Control Space; model 0x1)", LPC_GPDMA->DMACRawIntErrStat); LPC_GPDMA->DMACIntErrClr = 0xFF;
    dma_run(0x60000000u, (uint32_t)ddst, DCTL(1, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0); lh("D45", "RawIntErrStat after a read of the unmapped 0x60000000 (model 0x1)", LPC_GPDMA->DMACRawIntErrStat); LPC_GPDMA->DMACIntErrClr = 0xFF;
    dma_run((uint32_t)&LPC_GPDMA->DMACConfig, (uint32_t)ddst, DCTL(1, 0, 0, 2, 2, 0), 0); lh("D46", "RawIntErrStat after reading DMACConfig itself as a source (model 0)", LPC_GPDMA->DMACRawIntErrStat); LPC_GPDMA->DMACIntErrClr = 0xFF;
    dma_run((uint32_t)dsrc, (uint32_t)&LPC_GPIO2->FIOPIN, DCTL(1, 0, 0, 2, 2, DMA_CTRL_SI), 0); lh("D47", "RawIntErrStat after a write to the fast GPIO FIO2PIN (model 0: reachable)", LPC_GPDMA->DMACRawIntErrStat); LPC_GPDMA->DMACIntErrClr = 0xFF;
    /* ---- halt, active, progress */
    dma_clear(); LPC_GPDMA->DMACIntTCClear = 0xFF;
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = DCTL(16, 1, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_HALT; for (volatile int i = 0; i < 300; i++) { }
    lh("D48", "Halt = 1 at the start: ddst[0] after 300 loop turns (model 0: nothing moves)", ddst[0]); lh("D49", "Active bit (Config bit 17) of a halted channel with nothing started", (LPC_GPDMACH0->DMACCConfig >> 17) & 1);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E; { uint32_t g = GUARD; while ((LPC_GPDMA->DMACEnbldChns & 1) && --g) { } } lh("D50", "after clearing Halt the transfer completes: ddst[15]", ddst[15]);
    dma_clear(); LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = DCTL(512 > 256 ? 256 : 256, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E; uint32_t act = (LPC_GPDMACH0->DMACCConfig >> 17) & 1; for (volatile int i = 0; i < 20; i++) { }
    uint32_t rem = LPC_GPDMACH0->DMACCControl & 0xFFF; LPC_GPDMACH0->DMACCConfig = 0; for (volatile int i = 0; i < 50; i++) { } uint32_t rem2 = LPC_GPDMACH0->DMACCControl & 0xFFF;
    lh("D51", "Active bit right after enabling a long memory to memory transfer (model 1)", act); ld("E9", "TransferSize still to do after about 20 loop turns of a 256 word single-transfer copy", rem);
    lh("D52", "TransferSize read back after clearing E (the transfer stopped there)", rem2); lh("D53", "DMACEnbldChns after clearing E", LPC_GPDMA->DMACEnbldChns);
    /* ---- linked list: two items of 16 words, then compare with one item of 32 words */
    dma_clear(); for (int i = 0; i < 32; i++) dsrc[i] = 0xC0DE0000u + i;
    dl[0].SrcAddr = (uint32_t)&dsrc[16]; dl[0].DestAddr = (uint32_t)&ddst[16]; dl[0].LLI = 0; dl[0].Control = DCTL(16, 1, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI | DMA_CTRL_I);
    LPC_GPDMA->DMACIntTCClear = 0xFF; LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH0->DMACCLLI = (uint32_t)&dl[0]; LPC_GPDMACH0->DMACCControl = DCTL(16, 1, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI);
    { uint32_t t0 = cyc(); LPC_GPDMACH0->DMACCConfig = DMA_CFG_E; uint32_t g = GUARD; while ((LPC_GPDMA->DMACEnbldChns & 1) && --g) { } uint32_t e = elapsed(t0);
      ld("E10", "two linked items of 16 words each [cycles]", e); }
    lh("D54", "list: ddst[31] after the second item (0xC0DE001F)", ddst[31]); lh("D55", "list: LLI register after the last item", LPC_GPDMACH0->DMACCLLI); lh("D56", "list: RawIntTCStat (only the last item has I)", LPC_GPDMA->DMACRawIntTCStat);
    dma_clear(); LPC_GPDMA->DMACIntTCClear = 0xFF; ld("E11", "one item of 32 words (compare with E10: the cost of loading a list item) [cycles]", dma_run((uint32_t)dsrc, (uint32_t)ddst, DCTL(32, 1, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI), 0));
    /* ---- UART2 TX as a request source (no wire needed: UART2 TXD is not on a pin; very slow baud so the FIFO does not drain) */
    LPC_SC->PCONP |= (1u << 24); LPC_UART2->LCR = 0x83; LPC_UART2->DLL = 255; LPC_UART2->DLM = 0; LPC_UART2->LCR = 3;
    for (int i = 0; i < 40; i++) ((volatile uint8_t *)dsrc)[i] = 0x30 + i;
    #define U2MOVED(db, fcr) ({ LPC_UART2->FCR = 0x06; LPC_UART2->FCR = (fcr); LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)&LPC_UART2->THR; LPC_GPDMACH0->DMACCLLI = 0; \
        LPC_GPDMACH0->DMACCControl = DCTL(40, 0, (db), 0, 0, DMA_CTRL_SI); LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_UART2_TX) | DMA_CFG_FLOW(DMA_FLOW_M2P); \
        for (volatile int i = 0; i < 400; i++) { } uint32_t moved = LPC_GPDMACH0->DMACCSrcAddr - (uint32_t)dsrc; LPC_GPDMACH0->DMACCConfig = 0; moved; })
    lh("D57", "UART2 TX DMA (line 12), FCR = 0x09 (FIFO + DMA mode), burst size 1: bytes moved into a UART whose FIFO does not drain (the request stays while the FIFO is not full; model 17 = FIFO 16 + shift register)", U2MOVED(0, 0x09));
    lh("D58", "the same with FCR = 0x01 (FIFO but no DMA mode bit 3; model 0: no request)", U2MOVED(0, 0x01));
    lh("D59", "the same with FCR = 0x00 (FIFO off; model 0)", U2MOVED(0, 0x00));
    lh("D60", "FCR = 0x09 and DBSize = 4 (the UART only makes burst requests, asserted while its FIFO is not full: the last burst overfills it and the extra bytes are lost; bytes taken from memory, model 20)", U2MOVED(1, 0x09));
    LPC_UART2->FCR = 0x06;
    /* ---- Timer3 match as a request source (line 14, DMAREQSEL bit 6); MR0 = 99 -> 100 PCLK ticks = 400 cycles */
    LPC_SC->PCONP |= (1u << 23); LPC_SC->DMAREQSEL = 1u << 6; LPC_TIM3->TCR = 2; LPC_TIM3->PR = 0; LPC_TIM3->MR0 = 99; LPC_TIM3->MCR = 2; LPC_TIM3->IR = 0xFF;
    dma_clear(); for (int i = 0; i < 4; i++) dsrc[i] = 0xA0 + i;
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = DCTL(4, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI);
    { uint32_t t[4] = {0, 0, 0, 0}, t0 = cyc(), g = GUARD; LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_MAT3_0) | DMA_CFG_FLOW(DMA_FLOW_M2P); LPC_TIM3->TCR = 1;
      while (g--) { for (int k = 0; k < 4; k++) if (!t[k] && ddst[k]) t[k] = elapsed(t0) ? elapsed(t0) : 1; if (t[3]) break; }
      ld("E12", "Timer3 MR0 paced DMA: cycles from starting the timer to the first transfer (MR0 = 99: 400 cycles)", t[0]); ld("E13", "cycles between the first and the second transfer (400 = one timer period)", t[1] - t[0]); ld("E14", "cycles between the second and the third transfer", t[2] - t[1]); }
    LPC_TIM3->TCR = 0; LPC_GPDMACH0->DMACCConfig = 0;
    dma_clear(); LPC_TIM3->TCR = 2; LPC_TIM3->MCR = 0; LPC_TIM3->IR = 0xFF; LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH0->DMACCControl = DCTL(4, 0, 0, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_MAT3_0) | DMA_CFG_FLOW(DMA_FLOW_M2P); LPC_TIM3->TCR = 1; for (volatile int i = 0; i < 300; i++) { }
    lh("D61", "Timer3 match with MCR = 0 (no interrupt, no reset): ddst[0] after the first match (model 0xA0: the request does not need MCR)", ddst[0]); LPC_TIM3->TCR = 0; LPC_GPDMACH0->DMACCConfig = 0; LPC_SC->DMAREQSEL = 0;
    /* ---- the DAC: period of the time-out counter and the register bits. UM10360 30.4: P0.26 must be AOUT before any DAC register is accessed (P0.26 drives an analog level from here to D74) */
    uint32_t dps1 = LPC_PINCON->PINSEL1, dpm1 = LPC_PINCON->PINMODE1;
    LPC_PINCON->PINSEL1 = (dps1 & ~(3u << 20)) | (2u << 20); LPC_PINCON->PINMODE1 = (dpm1 & ~(3u << 20)) | (2u << 20);
    LPC_DAC->DACR = 0; LPC_DAC->DACCNTVAL = 99; LPC_DAC->DACCTRL = 0xF; lh("D62", "DACCTRL read back after writing 0xF (model 0xE, INT_DMA_REQ read only; bit 0 may already be set)", LPC_DAC->DACCTRL & 0xE);
    LPC_DAC->DACCTRL = 0; LPC_DAC->DACCNTVAL = 0x12345; lh("D63", "DACCNTVAL read back after writing 0x12345 (model 0x2345)", LPC_DAC->DACCNTVAL); LPC_DAC->DACCTRL = 0; LPC_DAC->DACCNTVAL = 99; LPC_DAC->DACCTRL = 4;
    { uint32_t t[3] = {0, 0, 0}; LPC_DAC->DACR = 0; uint32_t t0 = cyc(); for (int k = 0; k < 3; k++) { uint32_t g = GUARD; while (!(LPC_DAC->DACCTRL & 1) && --g) { } t[k] = elapsed(t0); LPC_DAC->DACR = 0; }
      ld("E15", "DAC time-out counter, DACCNTVAL = 99: cycles to the first INT_DMA_REQ (model 396 = 99 x 4)", t[0]); ld("E16", "cycles between the first and second request (396 if the period is DACCNTVAL clocks, 400 if DACCNTVAL + 1)", t[1] - t[0]); }
    LPC_DAC->DACCTRL = 0; lh("D64", "DACR read back after writing 0x1FFFF (VALUE + BIAS: model 0x1FFC0)", (LPC_DAC->DACR = 0x1FFFF, LPC_DAC->DACR)); LPC_DAC->DACR = 0;
    /* the manual says the DAC registers may only be accessed with AOUT selected: does the chip ignore them otherwise? (label printed first in case the access faults) */
    LPC_DAC->DACCNTVAL = 0x42; LPC_PINCON->PINSEL1 = dps1 & ~(3u << 20);
    puts_("D73 DACCNTVAL written 0x1234 and read back with P0.26 NOT switched to AOUT (model 0: the access is ignored and reads 0) = "); LPC_DAC->DACCNTVAL = 0x1234; hex_(LPC_DAC->DACCNTVAL); puts_("\r\n");
    LPC_PINCON->PINSEL1 = (dps1 & ~(3u << 20)) | (2u << 20);
    lh("D74", "DACCNTVAL after switching AOUT on again (0x42: the write without AOUT was ignored, 0x1234: it was accepted; model 0x42)", LPC_DAC->DACCNTVAL);
    LPC_DAC->DACCNTVAL = 0; LPC_PINCON->PINSEL1 = dps1; LPC_PINCON->PINMODE1 = dpm1;
    /* ---- the ADC as a request source: four burst conversions of a floating input by DMA (the DONE flags are deterministic, the values are not) */
    LPC_SC->PCONP |= PCONP_PCADC; LPC_ADC->ADINTEN = 1; dma_clear();
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)&LPC_ADC->ADDR0; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = DCTL(4, 0, 0, 2, 2, DMA_CTRL_DI);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_SRCPER(DMA_REQ_ADC) | DMA_CFG_FLOW(DMA_FLOW_P2M); LPC_ADC->ADCR = (1u << 0) | (3u << 8) | ADCR_BURST | ADCR_PDN;
    { uint32_t g = GUARD * 4; while ((LPC_GPDMA->DMACEnbldChns & 1) && --g) { } } LPC_ADC->ADCR = 0;
    lh("D65", "ADC burst by DMA (line 4, AD0INTEN = 1): number of the 4 words with DONE set (model 4)", (ddst[0] >> 31) + (ddst[1] >> 31) + (ddst[2] >> 31) + (ddst[3] >> 31)); lh("D66", "DMACEnbldChns after the 4 conversions (the channel finished: 0)", LPC_GPDMA->DMACEnbldChns);
    /* ---- SSP0 in loopback with a TX channel and an RX channel (no pin function selected: nothing leaves the chip) */
    LPC_SSP0->CR1 = 0; LPC_SSP0->CR0 = 7; LPC_SSP0->CPSR = 2; LPC_SSP0->CR1 = SSP_CR1_LBM | SSP_CR1_SSE; LPC_SSP0->DMACR = 3; dma_clear();
    for (int i = 0; i < 16; i++) ((volatile uint8_t *)dsrc)[i] = 0x40 + i;
    LPC_GPDMACH1->DMACCSrcAddr = (uint32_t)&LPC_SSP0->DR; LPC_GPDMACH1->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH1->DMACCLLI = 0; LPC_GPDMACH1->DMACCControl = DCTL(16, 1, 0, 0, 0, DMA_CTRL_DI);
    LPC_GPDMACH1->DMACCConfig = DMA_CFG_E | DMA_CFG_SRCPER(DMA_REQ_SSP0_RX) | DMA_CFG_FLOW(DMA_FLOW_P2M);
    LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)&LPC_SSP0->DR; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = DCTL(16, 0, 1, 0, 0, DMA_CTRL_SI);
    { uint32_t t0 = cyc(); LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(DMA_REQ_SSP0_TX) | DMA_CFG_FLOW(DMA_FLOW_M2P); uint32_t g = GUARD * 2; while ((LPC_GPDMA->DMACEnbldChns & 3) && --g) { } uint32_t e = elapsed(t0);
      ld("E17", "SSP0 loopback, 16 bytes by two DMA channels (TX bursts of 4, RX bursts of 4): cycles until both channels are done (model about 1100: 16 x 64 cycles of SCK)", g ? e : 0xFFFFFFFFu); }
    lh("D67", "SSP loopback by DMA: the first four received bytes (0x43424140)", ddst[0]); lh("D68", "the last four received bytes (0x4F4E4D4C)", ddst[3]); lh("D69", "SSP0 RIS after the transfer (no overrun: bit 0 clear)", LPC_SSP0->RIS & 1);
    lh("D75", "DMACSoftBReq read while SSP0 TX has a DMA request pending (TXDMAE = 1, TX FIFO empty) and no channel serves it (0x1: the read shows hardware requests too; model 0: software requests only)", LPC_GPDMA->DMACSoftBReq);
    lh("D76", "DMACSoftSReq read at the same moment (model 0)", LPC_GPDMA->DMACSoftSReq);
    LPC_SSP0->DMACR = 0; LPC_SSP0->CR1 = 0;
    /* ---- software burst request on a line that no peripheral drives here (line 5, I2S): one burst of 4 */
    dma_clear(); for (int i = 0; i < 16; i++) dsrc[i] = 0xB0 + i; LPC_GPDMACH0->DMACCSrcAddr = (uint32_t)dsrc; LPC_GPDMACH0->DMACCDestAddr = (uint32_t)ddst; LPC_GPDMACH0->DMACCLLI = 0; LPC_GPDMACH0->DMACCControl = DCTL(16, 0, 1, 2, 2, DMA_CTRL_SI | DMA_CTRL_DI);
    LPC_GPDMACH0->DMACCConfig = DMA_CFG_E | DMA_CFG_DESTPER(5) | DMA_CFG_FLOW(DMA_FLOW_M2P); for (volatile int i = 0; i < 100; i++) { }
    lh("D70", "memory to peripheral on line 5 with no request: ddst[0] after 100 loop turns (model 0)", ddst[0]); LPC_GPDMA->DMACSoftBReq = 1u << 5; for (volatile int i = 0; i < 100; i++) { }
    lh("D71", "after a software burst request (DMACSoftBReq bit 5; DBSize = 4): TransferSize left (model 12)", LPC_GPDMACH0->DMACCControl & 0xFFF); lh("D72", "DMACSoftBReq afterwards (the request is used up: 0)", LPC_GPDMA->DMACSoftBReq);
    LPC_GPDMACH0->DMACCConfig = 0;
    /* ---- LAST: reading the registers with the power bit clear might fault on real silicon: the label is printed first */
    puts_("D99 GPDMA register read with PCONP bit 29 cleared (model: reads 0, writes ignored; if this line is the last one the board faulted and the remaining lines are lost) = "); 
    LPC_SC->PCONP &= ~PCONP_PCGPDMA; { uint32_t v = LPC_GPDMA->DMACConfig; hex_(v); puts_("\r\n"); } LPC_SC->PCONP |= PCONP_PCGPDMA;
}

void *__attribute__((optimize("no-tree-loop-distribute-patterns"))) memset(void *d, int c, unsigned n) { unsigned char *p = (unsigned char *)d; while (n--) *p++ = (unsigned char)c; return d; }

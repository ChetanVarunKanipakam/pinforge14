# Simulator vs. real LPC1768

`hw_validate.c` prints one line per measurement on **UART0** (P0.2 = TXD0, P0.3 = RXD0, **9600 8N1**) and ends with `END`.
It runs from the internal 4 MHz RC oscillator only, so it is safe on any LPC1768 board.

1. Build: `node tests/hw-validation/run-sim.js` compiles the firmware, runs it in the simulator and writes
   `hw_validate.bin` (boot checksum already patched, flash it as-is) and `expected_sim.txt` (what the simulator predicts).
2. Flash `hw_validate.bin` to the board with your usual tool, open a serial terminal at 9600 8N1 and reset the board.
   Save everything up to `END` to `board.txt`.
3. Compare: `node tests/hw-validation/compare.js board.txt`

Timer lines T1-T5 measure 8 consecutive periods and may differ by up to 24 cycles (poll-loop jitter); everything else must match exactly.
`P2`, `P9` and `P12` (PLL lock timing) are reported as notes: whatever the board measures becomes the model's value.
`R1-R12` just report what your boot ROM leaves in the registers.
Test **G** uses header pin **P2.7** (`VP_PORT` / `VP_PIN` at the top of the file) - change it if that pin is wired to something on your board.
Add `-DTRY_UNPOWERED` to also read a peripheral whose power bit is off (**X1**; skipped by default because a bus fault on the real chip would stop the output).

## What each line is asking the hardware

| Line | Question the model currently assumes an answer to |
|------|----------------------------------------------------|
| R1-R14 | PCONP / FLASHCFG / PLL / PCLKSEL / RSID values at user-code entry; 5 implemented NVIC priority bits |
| U1-U3, U5 | UART0 reset values; LSR/IIR |
| T1 | 8 timer periods with MR0 reset = 8 x (MR0+1) PCLK cycles |
| **T2** | **With a prescaler the reset happens on the prescaled boundary: period (MR0+1) x (PR+1) PCLK** (the alternative is one PCLK after the match) |
| **T3** | MR0 = 0 with reset: the comparator already sees TC == MR0 when counting starts, so the period is one PCLK |
| T4, T5 | PCLKSEL divider and TC rate |
| P1-P3 | PLL0STAT bits right after enable and when locked; **P2 = lock time** (the model uses 50 us) |
| P4-P6 | Connect / disconnect / disable status bits |
| **P7, P8** | **Connect requested in the same feed as enable (before lock): does it connect by itself once locked?** (the model says yes) |
| P9-P12 | PLOCK sampled for 20000 cycles after enable: first time it reads 1, how often it drops back to 0, level at the end (a first board showed the lock bit missing right after it had been seen) |
| Q11-Q46 | PLOCK edges after four PLL starts (Q1x first after reset, Q2x re-enabled at once, Q3x after 20000 cycles off, Q4x after about 400000 cycles off): Q<case>1..5 = cycle of each edge, Q<case>6 = number of edges. A real board showed the lock bit rise at ~220 cycles, drop at ~267 and rise again at ~352 on the first start |
| P13-P14 | six PLOCK reads right after it was first seen, back to back / with a gap (bit i = read i; 63 = all 1) |
| G12-G13 | back-to-back FIOPIN reads needed until the new level shows after FIOSET / FIOCLR (0 = visible at once) |
| W1-W11 | PWM1 and the Timer2 match output: W1-W4 shadow registers and LER (taken over with the counter held in reset / after only a reset pulse / on a running counter), W5-W8 period 4000 cycles, 25 % pulse, double edge at 800 and 2800 cycles (pins P2.0 and P2.4, read back through FIOPIN), W9 output low for one tick when MR1 = MR0, W10 MAT2.0 toggle every 4000 cycles (pin P0.6), W11 MR0 of W2 |
| W12-W13 | read-back of MR1 written without LER (77 = written value, 60 = live value); cycles from enabling the PWM counter to the first rising edge (about 4000 = the first cycle is low, about 0 = high at once) |
| X11-X46 | every edge of PWM1.1 after enabling the counter for MR1 = MR0 = 99 / 98 / 100 at PR = 99 and MR1 = MR0 at PR = 0 (X<case>1-5 = cycle of the edge, X<case>6 = number of edges); needed to explain W9 |
| V11-V46, Y1-Y4 | the W9 case replayed with four waits before the start (none / wait for a low pin / about 1000 cycles / about 40000 cycles): every edge of PWM1.1 (V<case>1-5 = cycle, V<case>6 = number of edges) and the pin level just before the start (Y) |
| G10-G11 | P2.11-P2.13 each driven high / low and read after a wait (free pins give 3800 / 0) |
| G1-G3 | Floating-pin level with pull-up / pull-down / no pull |
| G7-G9 | Port 2 pins 0-13 read with pull-up / pull-down / no pull: bit n set = P2.n reads 1 (free pins read 3FFF / 0 / 0; a pin that differs is driven by the board) |
| G4-G6 | FIOSET, FIOMASK and FIOCLR semantics |
| U4 | LSR right after two back-to-back THR writes (FIFO enabled) |
| S1-S8 | SSP0 reset values at entry: CR0, CR1, SR, CPSR, IMSC, RIS, MIS, DMACR (the model says 0, 0, 0x03, 0, 0, 0x08, 0, 0) |
| S9-S11 | CPSR read back after writing 3 / 0 / 255 (model: bit 0 always reads 0, so 2 / 0 / 0xFE) |
| S12-S14 | SR and RIS right after enabling in loopback; DR read on an **empty RX FIFO** (model: 0) |
| S15-S19 | SR when a frame is done; loopback data for 8 bit, 4 bit (DSS = 3: 0xFF reads 0x0F), 16 bit frames and a write with bit 8 set at DSS = 7 (model: bit 8 dropped) |
| **S20-S24** | **Receive overrun: 9 frames without reading the RX FIFO. RIS bit 0 (ROR), and which frames survive (model: the first eight, the ninth is lost)** |
| S25-S29 | RXRIS after 1-5 unread frames (model: set from 4 = half full), RTRIS, TXRIS, ICR, IMSC / MIS read-back |
| S33-S34 | CR1.MS writable only while SSE = 0 |
| S30-S32 | P0.15 (SCK0) idle level for CPOL = 0 / 1 and P0.16 (SSEL0) idle level (read through FIOPIN with the SSP function selected: **if your board drives these pins from something else they will differ**) |
| Z1-Z2 | cycles from the DR write until BSY reads 1 / 0 for one 8 bit frame at SCK = PCLK/2 (model: about 14 / 89 including poll overhead) |
| Z3 | cycles from the DR write until RIS.RTRIS (receive timeout, 32 bit times after the frame; model: 336) |
| **Z4-Z7** | **slow clock (400 cycles per bit): cycles until SSEL0 falls, until it is high again, until BSY = 0 and until RNE = 1 (start delay and the extra time SSEL stays low after the last clock)** |
| **Z8-Z10** | **two back-to-back 8 bit frames: does SSEL0 pulse high between them (CPHA = 0)? The model keeps it low (Z8 about 7200, Z9 = 0). A board that pulses it gives Z8 about 3600 and a Z9 value** |

Every mismatch is a bug in the model (or a wrong assumption written down here): send the `compare.js` output back and it gets fixed, then the
expected file is regenerated.

## SSP lines (added 3 Dec 2026)

`S` lines are values and must match exactly, `Z` lines are cycle counts and may differ by 24 cycles. Everything runs in the SSP loopback mode (`CR1.LBM = 1`), so no wire or device is needed.
The older lines are untouched: the new code is in its own function (`ssp_tests`, called from `main`) so that `main()` compiles as before; the poll-loop timing lines W5-W13 of the regenerated `expected_sim.txt` moved by 3-9 cycles
(inside the 24-cycle tolerance) and every exact line is identical to the previous file. The `board*.txt` captures are from the earlier firmware: `compare.js` reports the new S / Z lines as MISSING for them, which is expected.
**Re-flash `hw_validate.bin`, capture the output and send it back**: the bold rows are the ones where the model is a guess.

## GPDMA lines (added 8 Dec 2026; D19, D57, D60 relabelled and D73-D76 added after the UM10360 check the same day)

`D` lines are values and must match exactly (D99 is the last line and may hang the board: its label is printed before the read, so a missing value tells the story), `E` lines are cycle counts (tolerance 24 cycles: they are meant to CALIBRATE the model constants, so expect them to differ; E12-E14 are polled and can be off by up to about 60 cycles). No wiring is needed: UART2 (TXD not on a pin, a very slow baud rate so its FIFO does not drain), Timer3, SSP0 in loopback, the ADC with a floating input and the DAC are the request sources.

| Lines | What they ask |
|---|---|
| D1-D13 | power bit at entry, then the reset values of the controller and channel 0 registers |
| D14-D21 | which bits are writable (SrcAddr, DestAddr, LLI, Control, Config, DMACConfig, DMACSync, SC.DMAREQSEL); D19: UM10360 has only E and M in DMACConfig (model 0x3) |
| E1-E7, D22-D33 | memory to memory timing: 16 words / 256 words (bursts of 16, single, one burst of 256), flash source, AHB SRAM destination, 8 bit transfers, and the results and final register values (addresses advance, TransferSize 0, E cleared, TC flags, masks) |
| D34-D38 | width conversion and increments (8 -> 32 packing, 32 -> 8 and 32 -> 16 unpacking, SI / DI) |
| E8, D39-D47 | errors: cycles until an unmapped write stops the channel, the flags, and whether flash writes, the NVIC (System Control Space), unmapped reads, DMACConfig as a source and FIO2PIN as a destination are errors |
| D48-D53, E9 | Halt, the Active bit, TransferSize read back while running and after clearing E |
| E10, E11, D54-D56 | a linked list of two items against one item of the same total length (the cost of loading an item), the list registers afterwards |
| **D57-D60** | **UART2 TX requests: how many bytes does the DMA take from memory for a UART whose FIFO does not drain with FCR = 0x09, 0x01 (no DMA mode bit), 0x00 and with burst size 4 (model: 17, 0, 0, 20: the UART only makes burst requests, asserted while its FIFO is not full, so the last burst of 4 overfills it)** |
| E12-E14, D61 | Timer3 MR0 paced DMA: first transfer and the spacing (400 cycles), and whether the match makes a request with MCR = 0 |
| D62-D64, E15, E16 | DAC register bits, the time-out counter period for DACCNTVAL = 99 (396 or 400 cycles?). These lines now switch P0.26 to AOUT first (UM10360 30.4), so P0.26 carries an analog level from D62 to D74 |
| **D73, D74** | **DAC registers with P0.26 NOT switched to AOUT: is the write ignored and does the read give 0? (model: D73 = 0, D74 = 0x42; a board that accepts the access gives 0x1234 twice). D73's label is printed before the access** |
| D65, D66 | the ADC as a request source (four conversions by DMA, DONE flags) |
| E17, D67-D69 | SSP0 loopback with a TX and an RX channel: time, data, overrun flag |
| D70-D72 | a software burst request on a line without hardware requests |
| **D75, D76** | **DMACSoftBReq / DMACSoftSReq read while SSP0 TX has a hardware request pending and no channel serves it: does the read show hardware requests too? (UM10360 31.5.9 is ambiguous; model 0 / 0)** |
| D99 | reading the GPDMA registers with PCONP bit 29 cleared (might fault) |

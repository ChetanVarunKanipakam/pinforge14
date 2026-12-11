# Prompt to continue in a new chat

Paste this into a new chat together with the project zip.

---

I am continuing a project called **PinForge**: a browser-based microcontroller simulator in the style of Wokwi (it runs real compiled ARM firmware). The attached zip is the whole project. Please unzip it, read `README.md` and `LPC1768_STATUS.md` first, set up the tools (see "Setup"), run `sh tests/run-all.sh` to confirm everything is green (24 suites, about 4 minutes: run them in two groups), and then continue.

**My rules (follow them strictly)**
1. Test everything yourself and keep fixing until it works. Never ask me to test a build. The only exception is the optional hardware validation firmware in `tests/hw-validation`, which needs my LPC1768 board.
2. "Replica" means it must match Wokwi in look AND behavior, not just be inspired by it.
3. Code that works in the simulator must work on real hardware (same registers, same timing rules, same mistakes punished). When the real board and the simulator disagree, the board is right.
4. Do one thing at a time. Tell me what you are about to do in a few words, then do it. Keep answers short and concrete, and never claim something works unless a test shows it. If you have not run something, say so.
5. I use a phone; I look at the preview in a narrow window. My board is an NSK LPC1768 development board (not always with me).
6. Send me the project zip and the preview page only when I say I need to deploy (or ask for them). Otherwise just report the work. Send a firmware `.hex` only when a hardware test round needs it.

**Setup (a fresh sandbox has none of this)**
- `apt-get update && apt-get install -y gcc-arm-none-eabi` (ARM compiler for the examples and test firmware).
- `npm i --no-save jsdom canvas` in ONE command (installing them separately removes the first one). `canvas` is only needed for `tools/render-scope.js`.
- To rebuild examples after changing `examples-src`: start the compile server from a script with `RATE=1000 PORT=3111 node server.js &` (save the PID, kill by PID, never `pkill -f "node server.js"`), then `node tools/build-examples.js http://localhost:3111`, then `node tools/build.js`.

**What exists** (details in the two markdown files)
- Modular emulator: `src/core` (Cortex-M CPU, NVIC, SysTick), `src/chip` (stm32f103, lpc1768), `src/peripheral` (gpio, exti, usart, adc, timers, i2c, uart, pwm-lpc17...). UI in `src/ui`, parts in `src/parts`. `node tools/build.js` assembles the single-file `public/index.html` from `src/manifest.json`. `server.js` is the compile server (`target: stm32f103 | lpc1768`).
- Two boards in a board selector: STM32 Blue Pill, and the PinForge LPC1768 board. LPC1768 has: system control and PLL0, pin connect + GPIO, GPIO and external interrupts, Timer0-3 (with match output pins), PWM1, UART0-3, ADC, I2C0-2, **SSP0 / SSP1 (SPI, FIFOs, master and slave, loopback, interrupts)**, **GPDMA (8 channels, all flow modes, linked lists, bursts, interrupts; `src/peripheral/gpdma-lpc17.js`)** and **DAC (`dac-lpc17.js`, analog level on P0.26 visible to the ADC and the scope)**. DMA request sources: SSP0/1 TX+RX, UART0-3 TX+RX (FCR bit 3), ADC, Timer match MAT0/MAT1 (SC.DMAREQSEL), DAC. Not yet: I2S, RTC, USB, Ethernet, CAN, capture inputs on timers and PWM1, DMA on the Blue Pill (STM32 DMA1 is a different controller).
- Parts on both boards: HC-SR04, DHT11, DHT22, PIR, LDR module, NTC module, 5 V supply part, servo, buzzer, LEDs, buttons, displays. Oscilloscopes: DSO (4 ch) and CRO (2 ch), Oscilloscope tab, six scope examples; `node tools/render-scope.js` renders a scope screen to a PNG. SPI parts (LPC1768): 74HC595, W25Q flash, MAX7219 (8-digit 7-segment, 8x8, 4 chained 8x8), MCP3008 ADC, SD / SDHC card (SPI mode), ST7735 / ILI9341 TFT (canvas picture, smooth presentation). Dock tabs: Serial, CPU Registers, **DMA (LPC1768: per-channel monitor)**, Logic Analyzer, Oscilloscope, I2C Monitor.
- 61 examples in the page (26 for the LPC1768: the SPI ones, and 7 `lpc_dma_*`: memcpy, lli, uart, adc, gpio (timer-paced LED sweep), dac (sine on the scope, read back by the ADC), tft (SSP DMA fill)).
- Tests: `sh tests/run-all.sh [suite ...]` (25 suites, all green when I stopped; the full run takes about 4 minutes: run it in two groups, e.g. `sh tests/run-all.sh e2e_spi e2e_tft e2e_dma`). `tests/t_equiv.js` compares against a frozen copy of the original emulator. `t_dma.js` = controller + request sources on the bare chip, `e2e_dma.js` = the DMA examples in the page.
- `tests/hw-validation/`: one firmware (`hw_validate.c` / `.bin` / `.hex`), its predicted output (`expected_sim.txt`, made by `node tests/hw-validation/run-sim.js`) and `compare.js board.txt` to compare a pasted serial output with the prediction. Board outputs of nine real runs are saved there (`board.txt` ... `board9.txt`).

**Hardware validation state (LPC1768, my NSK board)**
- Agreed with the simulator: reset values, UART0, timer periods, GPIO latch semantics, PLL0 registers, PWM1 (all of lines W, X, V, Y), Timer match outputs.
- Found and fixed from the board: timer MR0 = 0 gives no periodic flags; PLL0STAT bits 24/25 read back PLL0CON at once; FIOPIN of a pin driven by PWM1 or a match output returns the driven level; PWM1 period is MR0 ticks; PWM1 outputs keep their level through a counter reset and are set only at the first MR0 match; pending LER values are live at the counter start and at every reset; MRn reads back the written value.
- Known differences, deliberately not modelled: the PLL lock bit sometimes drops and re-asserts once about 45-130 cycles after it first rises (random per run, stable after about 95 us at 4 MHz); a pin switched to output reads its old level for a few cycles and a cleared pin needs one extra read to read 0; Port 2 pins P2.0-P2.10 are driven high by something on my board, P2.11-P2.13 are free. SCS, PCLKSEL0 and RSID at entry differ because of the board's bootloader.
- **A hardware round IS pending** (SSP + DMA + DAC): flash `tests/hw-validation/hw_validate.hex`, capture the UART0 output (9600 baud, up to `END`), then `node tests/hw-validation/compare.js board.txt`. New lines: S1-S34 / Z1-Z10 (SSP loopback, no wiring) and D1-D76 / E1-E17 / D99 (GPDMA, no wiring: UART2, Timer3, SSP0 loopback, the ADC and the DAC are the request sources; P0.26 carries the DAC level during D62-D74). D73-D76 were added after the data sheet check (DAC access without AOUT, DMACSoftBReq read-back). E lines are cycle counts: the DMA cost constants (`ARB`, `COST_*` in gpdma-lpc17.js) are ESTIMATES to calibrate from E1-E7 and E17. D99 reads the GPDMA with its power bit clear and might fault the board (it is the last line, its label is printed first). The older `board*.txt` captures are from the earlier firmware.

**Data sheet check (done 8 Dec 2026)**: the GPDMA, DAC, MAX7219, MCP3008, SD card and both TFT models were compared with their documents and corrected (details in `LPC1768_STATUS.md`, last section). The vendor sites are blocked from the shell, but `raw.githubusercontent.com` works: the GitHub copies used are listed there.

**Editor work (done 8-9 Dec 2026)**: Split side by side with a draggable divider, separate zoom for code / circuit / bottom panel, a scrollable parts menu, and Wokwi-style wires (bend points by clicking, segment drags, no overlapping wires, no wire over a foreign pin; see README "Wires" and "Wire rules"). Three LPC examples were re-laid out so their wires fit (lpc_knight, lpc_dma_gpio, lpc_spi_595) and the pull-ups of lpc_i2c_eeprom moved up 20 px.

**Plan (my original order, one at a time)**
1. DONE (needs the hardware answers above): SPI/SSP, DMA, data sheet check of the from-memory models. Next: calibrate the DMA timing and the unverified details with the board; STM32 DMA1 for the Blue Pill (7 channels, CCR / CNDTR / CPAR / CMAR, circular mode, HT / TC / TE flags; the request/ownership framework in `gpdma-lpc17.js` is LPC specific, only the idea of source objects carries over); I2S on the LPC1768.
2. STM32F411 Black Pill (needs Cortex-M4F instructions).
3. Multi-page website using my mockup theme (I will send the mockup).
4. ST HAL / CubeMX support.
5. More chips and parts (for example DS18B20 1-wire).

**Pitfalls learned (save yourself time)**
- Never end a line of a one-line JS function with a `//` comment: it swallows the rest of the line. Use `/* */`.
- `pkill -f "node server.js"` kills your own shell if that text is in the command line. Start the server from a script and kill by PID.
- The compile server limits 20 builds/min per client: start it with `RATE=1000` when running `node tools/build-examples.js`.
- jsdom has no canvas: tests stub `HTMLCanvasElement.prototype.getContext`.
- Event-driven parts schedule pin changes with `M.sched` at exact CPU cycles (`sAt` in `src/parts/sensors.js`); the old `drive()` polling only runs every 512 cycles.
- Level-sensitive interrupts must not re-pend while their handler runs (core fix); 16-bit shifts inside IT blocks must not touch flags (core fix).
- Editing part attributes must not leak into the stored example (`applyCircuit` copies `attrs`).
- The net builder treats a resistor as a wire; code that needs the real net of a pin (scope and logic analyzer I2C/PWM/UART alias) must use `netf(true)`.
- Timer2 and Timer3 are powered off at reset on the LPC1768 (PCONP bits 22, 23): firmware must switch them on, and the simulator punishes it if not.
- In the validation firmware a read-back of a PWM match register returns the written (shadow) value, so it says nothing about the live value; use pin edges. Reading FIOPIN at the exact moment a pin is switched to output shows the old level on the real chip.
- A `volatile` array initialiser in the freestanding firmware must not become a libc `memset`: declare arrays `volatile` and fill them in a loop.
- A test that loads a new example while another one is running is silently ignored: stop the simulation (`stopSim()`) before `pick`.
- Wires live in `src/ui/wiring.js` (router, rules, drawing with bends, segment drags, Wokwi route instructions); `draw.js` draws them, `inspector.js` has the clicks. A wire is `[from, to, colour]` plus optional `w.pts` (bend points). Rules: no overlap with a wire that shares no pin, never over a foreign pin, crossing is fine. `tests/e2e_wires.js` checks every example; `tests/browser/b_wires.js` clicks it in Chrome (mouse and touch). A new example must route with 0 red wires (e2e_wires fails otherwise): leave room between parts and pin headers.
- Layout controls (Split divider, panel edge, code / circuit / panel zoom) live in `src/ui/view-adjust.js`; `tests/e2e_layout.js` checks the logic, `tests/browser/b_layout.js` and `b_parts_menu.js` the real thing in Chrome (Chrome is at /usr/bin/google-chrome in the sandbox; `npm i --no-save playwright-core` first).
- Data sheets: vendor sites (nxp.com, analog.com, microchip.com ...) are blocked from the shell; `raw.githubusercontent.com` works, so search the web for a GitHub copy of the PDF and download its raw URL, then `pdftotext -layout` (figures: `pdftoppm -f N -l N -png`).
- Part warnings (`swarn`) go to the Serial Monitor text (`$("con")`), not to a field of the part state: tests read them from there.
- The TFT unit harness `TFU(type)` starts in 16-bit mode with a cleared screen; `TFU(type, true)` gives the real power-up state (18 bit, random memory). The SD harness `SDU(type, pre)` assumes the 74 wake-up clocks unless `pre` is given.

Start by setting up and running the tests, then tell me in two sentences what you found and what you will do first.

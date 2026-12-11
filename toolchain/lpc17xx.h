/* Minimal LPC1768 register header for PinForge (CMSIS LPC17xx.h names, so ordinary LPC code builds unchanged). */
#ifndef LPC17XX_H
#define LPC17XX_H
#include <stdint.h>
typedef struct { volatile uint32_t FIODIR, RESERVED0[3], FIOMASK, FIOPIN, FIOSET, FIOCLR; } LPC_GPIO_TypeDef;
typedef struct { volatile uint32_t PINSEL0, PINSEL1, PINSEL2, PINSEL3, PINSEL4, PINSEL5, PINSEL6, PINSEL7, PINSEL8, PINSEL9, PINSEL10, RESERVED0[5],
  PINMODE0, PINMODE1, PINMODE2, PINMODE3, PINMODE4, PINMODE5, PINMODE6, PINMODE7, PINMODE8, PINMODE9, PINMODE_OD0, PINMODE_OD1, PINMODE_OD2, PINMODE_OD3, PINMODE_OD4, I2CPADCFG; } LPC_PINCON_TypeDef;
typedef struct { volatile uint32_t FLASHCFG, RESERVED0[31], PLL0CON, PLL0CFG, PLL0STAT, PLL0FEED, RESERVED1[4], PLL1CON, PLL1CFG, PLL1STAT, PLL1FEED, RESERVED2[4],
  PCON, PCONP, RESERVED3[15], CCLKCFG, USBCLKCFG, CLKSRCSEL, RESERVED4[12], EXTINT, RESERVED5, EXTMODE, EXTPOLAR, RESERVED6[12], RSID, RESERVED7[7], SCS, RESERVED8, PCLKSEL0, PCLKSEL1, RESERVED9[4], USBIntSt, DMAREQSEL, CLKOUTCFG; } LPC_SC_TypeDef;
typedef struct { volatile uint32_t IR, TCR, TC, PR, PC, MCR, MR0, MR1, MR2, MR3, CCR, CR0, CR1, RESERVED0[2], EMR, RESERVED1[12], CTCR; } LPC_TIM_TypeDef;
typedef struct { volatile uint32_t IR, TCR, TC, PR, PC, MCR, MR0, MR1, MR2, MR3, CCR, CR0, CR1, CR2, CR3, RESERVED0, MR4, MR5, MR6, PCR, LER, RESERVED1[7], CTCR; } LPC_PWM_TypeDef;
typedef struct {
  union { volatile uint8_t RBR; volatile uint8_t THR; volatile uint8_t DLL; uint32_t RESERVED0; };
  union { volatile uint8_t DLM; volatile uint32_t IER; };
  union { volatile uint32_t IIR; volatile uint8_t FCR; };
  volatile uint8_t LCR; uint8_t RESERVED1[7];
  volatile uint8_t LSR; uint8_t RESERVED2[7];
  volatile uint8_t SCR; uint8_t RESERVED3[3];
  volatile uint32_t ACR;
  volatile uint8_t ICR; uint8_t RESERVED4[3];
  volatile uint8_t FDR; uint8_t RESERVED5[7];
  volatile uint8_t TER;
} LPC_UART_TypeDef;
typedef struct { volatile uint32_t IntStatus, IO0IntStatR, IO0IntStatF, IO0IntClr, IO0IntEnR, IO0IntEnF, RESERVED0[3], IO2IntStatR, IO2IntStatF, IO2IntClr, IO2IntEnR, IO2IntEnF; } LPC_GPIOINT_TypeDef;
typedef struct { volatile uint32_t ADCR, ADGDR, RESERVED0, ADINTEN, ADDR0, ADDR1, ADDR2, ADDR3, ADDR4, ADDR5, ADDR6, ADDR7, ADSTAT, ADTRM; } LPC_ADC_TypeDef;
typedef struct { volatile uint32_t I2CONSET, I2STAT, I2DAT, I2ADR0, I2SCLH, I2SCLL, I2CONCLR, MMCTRL, I2ADR1, I2ADR2, I2ADR3, I2DATA_BUFFER, I2MASK0, I2MASK1, I2MASK2, I2MASK3; } LPC_I2C_TypeDef;
typedef struct { volatile uint32_t CR0, CR1, DR, SR, CPSR, IMSC, RIS, MIS, ICR, DMACR; } LPC_SSP_TypeDef;
typedef struct { volatile uint32_t CTRL, LOAD, VAL, CALIB; } SysTick_TypeDef;
typedef struct { volatile uint32_t DMACIntStat, DMACIntTCStat, DMACIntTCClear, DMACIntErrStat, DMACIntErrClr, DMACRawIntTCStat, DMACRawIntErrStat, DMACEnbldChns,
  DMACSoftBReq, DMACSoftSReq, DMACSoftLBReq, DMACSoftLSReq, DMACConfig, DMACSync; } LPC_GPDMA_TypeDef;
typedef struct { volatile uint32_t DMACCSrcAddr, DMACCDestAddr, DMACCLLI, DMACCControl, DMACCConfig; } LPC_GPDMACH_TypeDef;
typedef struct { uint32_t SrcAddr, DestAddr, LLI, Control; } DMA_LLI_Type;   /* one linked list item: the DMAC loads these four words when TransferSize reaches 0 (must be word aligned) */
typedef struct { volatile uint32_t DACR, DACCTRL, DACCNTVAL; } LPC_DAC_TypeDef;

#define LPC_GPIO0   ((LPC_GPIO_TypeDef *)0x2009C000)
#define LPC_GPIO1   ((LPC_GPIO_TypeDef *)0x2009C020)
#define LPC_GPIO2   ((LPC_GPIO_TypeDef *)0x2009C040)
#define LPC_GPIO3   ((LPC_GPIO_TypeDef *)0x2009C060)
#define LPC_GPIO4   ((LPC_GPIO_TypeDef *)0x2009C080)
#define LPC_GPIOINT ((LPC_GPIOINT_TypeDef *)0x40028080)
#define LPC_PINCON  ((LPC_PINCON_TypeDef *)0x4002C000)
#define LPC_SC      ((LPC_SC_TypeDef *)0x400FC000)
#define LPC_TIM0    ((LPC_TIM_TypeDef *)0x40004000)
#define LPC_TIM1    ((LPC_TIM_TypeDef *)0x40008000)
#define LPC_PWM1    ((LPC_PWM_TypeDef *)0x40018000)
#define LPC_TIM2    ((LPC_TIM_TypeDef *)0x40090000)
#define LPC_TIM3    ((LPC_TIM_TypeDef *)0x40094000)
#define LPC_ADC     ((LPC_ADC_TypeDef *)0x40034000)
#define LPC_GPDMA   ((LPC_GPDMA_TypeDef *)0x50004000)
#define LPC_GPDMACH0 ((LPC_GPDMACH_TypeDef *)0x50004100)
#define LPC_GPDMACH1 ((LPC_GPDMACH_TypeDef *)0x50004120)
#define LPC_GPDMACH2 ((LPC_GPDMACH_TypeDef *)0x50004140)
#define LPC_GPDMACH3 ((LPC_GPDMACH_TypeDef *)0x50004160)
#define LPC_GPDMACH4 ((LPC_GPDMACH_TypeDef *)0x50004180)
#define LPC_GPDMACH5 ((LPC_GPDMACH_TypeDef *)0x500041A0)
#define LPC_GPDMACH6 ((LPC_GPDMACH_TypeDef *)0x500041C0)
#define LPC_GPDMACH7 ((LPC_GPDMACH_TypeDef *)0x500041E0)
#define LPC_DAC     ((LPC_DAC_TypeDef *)0x4008C000)
#define LPC_I2C0    ((LPC_I2C_TypeDef *)0x4001C000)
#define LPC_I2C1    ((LPC_I2C_TypeDef *)0x4005C000)
#define LPC_I2C2    ((LPC_I2C_TypeDef *)0x400A0000)
#define LPC_SSP0    ((LPC_SSP_TypeDef *)0x40088000)
#define LPC_SSP1    ((LPC_SSP_TypeDef *)0x40030000)
#define LPC_UART0   ((LPC_UART_TypeDef *)0x4000C000)
#define LPC_UART1   ((LPC_UART_TypeDef *)0x40010000)
#define LPC_UART2   ((LPC_UART_TypeDef *)0x40098000)
#define LPC_UART3   ((LPC_UART_TypeDef *)0x4009C000)
#define SysTick     ((SysTick_TypeDef *)0xE000E010)

/* IRQ numbers */
typedef enum { WDT_IRQn = 0, TIMER0_IRQn, TIMER1_IRQn, TIMER2_IRQn, TIMER3_IRQn, UART0_IRQn, UART1_IRQn, UART2_IRQn, UART3_IRQn, PWM1_IRQn,
  I2C0_IRQn, I2C1_IRQn, I2C2_IRQn, SPI_IRQn, SSP0_IRQn, SSP1_IRQn, PLL0_IRQn, RTC_IRQn, EINT0_IRQn, EINT1_IRQn, EINT2_IRQn, EINT3_IRQn, ADC_IRQn,
  BOD_IRQn, USB_IRQn, CAN_IRQn, DMA_IRQn, I2S_IRQn, ENET_IRQn, RIT_IRQn, MCPWM_IRQn, QEI_IRQn, PLL1_IRQn, USBActivity_IRQn, CANActivity_IRQn } IRQn_Type;

/* PCONP bits */
#define PCONP_PCTIM0 (1u<<1)
#define PCONP_PCTIM1 (1u<<2)
#define PCONP_PCUART0 (1u<<3)
#define PCONP_PCUART1 (1u<<4)
#define PCONP_PCSSP1 (1u<<10)
#define PCONP_PCSSP0 (1u<<21)
#define PCONP_PCI2C0 (1u<<7)
#define PCONP_PCI2C1 (1u<<19)
#define PCONP_PCI2C2 (1u<<26)
#define PCONP_PCADC (1u<<12)
#define PCONP_PCGPDMA (1u<<29)
#define PCONP_PCGPIO (1u<<15)
#define PCONP_PCTIM2 (1u<<22)
#define PCONP_PCTIM3 (1u<<23)
#define PCONP_PCUART2 (1u<<24)
#define PCONP_PCUART3 (1u<<25)
/* SCS / PLL0 bits */
#define SCS_OSCEN (1u<<5)
#define SCS_OSCSTAT (1u<<6)
#define PLL0STAT_PLLE (1u<<24)
#define PLL0STAT_PLLC (1u<<25)
#define PLL0STAT_PLOCK (1u<<26)
/* UART bits */
#define I2C_AA (1u<<2)
#define I2C_SI (1u<<3)
#define I2C_STO (1u<<4)
#define I2C_STA (1u<<5)
#define I2C_I2EN (1u<<6)
#define ADCR_PDN (1u<<21)
#define ADCR_BURST (1u<<16)
#define ADCR_START_NOW (1u<<24)
#define ADGDR_DONE (1u<<31)
/* GPDMA: Control register fields (DMACCnControl) */
#define DMA_CTRL_SIZE(n)   ((uint32_t)(n) & 0xFFF)            /* TransferSize: number of source transfers, 0..4095 */
#define DMA_CTRL_SBSIZE(x) (((uint32_t)(x) & 7) << 12)        /* source burst size code: 0 = 1, 1 = 4, 2 = 8, 3 = 16, 4 = 32, 5 = 64, 6 = 128, 7 = 256 transfers */
#define DMA_CTRL_DBSIZE(x) (((uint32_t)(x) & 7) << 15)
#define DMA_CTRL_SWIDTH(x) (((uint32_t)(x) & 7) << 18)        /* 0 = 8 bit, 1 = 16 bit, 2 = 32 bit */
#define DMA_CTRL_DWIDTH(x) (((uint32_t)(x) & 7) << 21)
#define DMA_CTRL_SI        (1u << 26)                         /* source address increment (not for a peripheral data register) */
#define DMA_CTRL_DI        (1u << 27)                         /* destination address increment */
#define DMA_CTRL_I         (1u << 31)                         /* terminal count interrupt for this transfer / list item */
#define DMA_BURST_1 0
#define DMA_BURST_4 1
#define DMA_BURST_8 2
#define DMA_BURST_16 3
#define DMA_BURST_32 4
#define DMA_BURST_64 5
#define DMA_BURST_128 6
#define DMA_BURST_256 7
#define DMA_WIDTH_8 0
#define DMA_WIDTH_16 1
#define DMA_WIDTH_32 2
/* GPDMA: Config register fields (DMACCnConfig) */
#define DMA_CFG_E          (1u << 0)                          /* channel enable */
#define DMA_CFG_SRCPER(n)  (((uint32_t)(n) & 31) << 1)        /* source peripheral: a request line number, see DMA_REQ_* */
#define DMA_CFG_DESTPER(n) (((uint32_t)(n) & 31) << 6)
#define DMA_CFG_FLOW(x)    (((uint32_t)(x) & 7) << 11)        /* DMA_FLOW_* */
#define DMA_CFG_IE         (1u << 14)                         /* unmask the error interrupt */
#define DMA_CFG_ITC        (1u << 15)                         /* unmask the terminal count interrupt */
#define DMA_CFG_LOCK       (1u << 16)
#define DMA_CFG_ACTIVE     (1u << 17)                         /* read only: data is in the channel FIFO */
#define DMA_CFG_HALT       (1u << 18)
#define DMA_FLOW_M2M 0                                        /* memory to memory, the DMAC counts TransferSize */
#define DMA_FLOW_M2P 1                                        /* memory to peripheral */
#define DMA_FLOW_P2M 2                                        /* peripheral to memory */
#define DMA_FLOW_P2P 3                                        /* peripheral to peripheral */
#define DMA_CONFIG_E (1u << 0)                                /* DMACConfig: controller enable */
/* GPDMA request lines (SC->DMAREQSEL bit n - 8 selects UART (0) or timer match (1) for lines 8-15) */
#define DMA_REQ_SSP0_TX 0
#define DMA_REQ_SSP0_RX 1
#define DMA_REQ_SSP1_TX 2
#define DMA_REQ_SSP1_RX 3
#define DMA_REQ_ADC 4
#define DMA_REQ_I2S0 5
#define DMA_REQ_I2S1 6
#define DMA_REQ_DAC 7
#define DMA_REQ_UART0_TX 8
#define DMA_REQ_UART0_RX 9
#define DMA_REQ_UART1_TX 10
#define DMA_REQ_UART1_RX 11
#define DMA_REQ_UART2_TX 12
#define DMA_REQ_UART2_RX 13
#define DMA_REQ_UART3_TX 14
#define DMA_REQ_UART3_RX 15
#define DMA_REQ_MAT0_0 8
#define DMA_REQ_MAT0_1 9
#define DMA_REQ_MAT1_0 10
#define DMA_REQ_MAT1_1 11
#define DMA_REQ_MAT2_0 12
#define DMA_REQ_MAT2_1 13
#define DMA_REQ_MAT3_0 14
#define DMA_REQ_MAT3_1 15
/* DAC: DACCTRL bits */
#define DAC_DMA_ENA (1u << 3)
#define DAC_CNT_ENA (1u << 2)
#define DAC_DBLBUF_ENA (1u << 1)
#define DAC_INT_DMA_REQ (1u << 0)
/* SSP bits */
#define SSP_SR_TFE (1u<<0)
#define SSP_SR_TNF (1u<<1)
#define SSP_SR_RNE (1u<<2)
#define SSP_SR_RFF (1u<<3)
#define SSP_SR_BSY (1u<<4)
#define SSP_CR1_LBM (1u<<0)
#define SSP_CR1_SSE (1u<<1)
#define SSP_CR1_MS  (1u<<2)
#define SSP_CR1_SOD (1u<<3)
#define SSP_INT_ROR (1u<<0)
#define SSP_INT_RT  (1u<<1)
#define SSP_INT_RX  (1u<<2)
#define SSP_INT_TX  (1u<<3)
#define LSR_RDR (1u<<0)
#define LSR_OE (1u<<1)
#define LSR_THRE (1u<<5)
#define LSR_TEMT (1u<<6)
#define LCR_DLAB (1u<<7)

static inline void NVIC_EnableIRQ(IRQn_Type n) { *(volatile uint32_t *)(0xE000E100 + 4 * ((unsigned)n >> 5)) = 1u << ((unsigned)n & 31); }
static inline void NVIC_DisableIRQ(IRQn_Type n) { *(volatile uint32_t *)(0xE000E180 + 4 * ((unsigned)n >> 5)) = 1u << ((unsigned)n & 31); }
static inline void NVIC_SetPriority(IRQn_Type n, uint32_t p) { *(volatile uint8_t *)(0xE000E400 + (unsigned)n) = (uint8_t)(p << 3); }   /* 5 implemented bits */
static inline void __disable_irq(void) { __asm volatile("cpsid i" ::: "memory"); }
static inline void __enable_irq(void) { __asm volatile("cpsie i" ::: "memory"); }
static inline void __WFI(void) { __asm volatile("wfi"); }
#endif

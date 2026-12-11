#include <stdint.h>
#include "lpc17xx.h"
/* Does nothing: the DMA tests program the controller from the test script (register writes on the bus) and let this loop run while the DMA engine works. */
int main(void) { for (;;) ; }

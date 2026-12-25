import type { SyllabiQSource } from '../types';

export const SAMPLE_COURSE_CODE = 'EC-304 / CS-302';

export const SAMPLE_NOTES_TITLE = 'AVR Microcontrollers & Data Structures (Combined Revision Deck)';

export const SAMPLE_NOTES_TEXT = `# Unit 1: AVR ATmega328P Microcontroller Architecture

## Core Features & Harvard Architecture
The ATmega328P is an 8-bit CMOS low-power microcontroller based on the AVR enhanced RISC architecture. It uses Harvard architecture with separate buses and memory spaces for program Flash (32 KB) and data SRAM (2 KB), plus 1 KB EEPROM for non-volatile parameters. Because instructions and data are fetched in parallel, most instructions execute in a single clock cycle, reaching throughput approaching 1 MIPS per MHz (up to 16 MHz on standard Arduino Uno boards).

- 32 general-purpose working registers (R0-R31), directly connected to the ALU for single-cycle arithmetic.
- 32-bit internal instruction pipeline: fetch one instruction while executing the previous one.
- Status Register (SREG) flags: I (Global Interrupt Enable), T (Bit Copy), H (Half Carry), S (Sign), V (Two's Complement Overflow), N (Negative), Z (Zero), C (Carry).

## GPIO Port Registers (DDRx, PORTx, PINx)
Digital I/O pins are grouped into ports: PORTB (D8-D13), PORTC (A0-A5), and PORTD (D0-D7).
- DDRx (Data Direction Register): 1 configures pin as OUTPUT; 0 configures pin as INPUT.
- PORTx (Port Data Register): In OUTPUT mode, writes HIGH (1) or LOW (0). In INPUT mode, writing 1 enables the internal pull-up resistor.
- PINx (Port Input Pins Register): Read-only register reflecting the actual logic voltage level on the physical pin.

Example (Configure PB5 as output and toggle):
DDRB |= (1 << PB5);
PORTB ^= (1 << PB5);

## Timers, PWM & Hardware Interrupts
ATmega328P provides three timers:
- Timer0 (8-bit, 0-255): Drives delay()/millis() and PWM on pins D5, D6.
- Timer1 (16-bit, 0-65535): High-resolution timing, input capture, and PWM on D9, D10.
- Timer2 (8-bit, 0-255): Asynchronous RTC mode and PWM on D3, D11.

Prescaler values divide the 16 MHz CPU clock by 1, 8, 64, 256, or 1024 to extend overflow intervals. Fast PWM mode varies duty cycle via OCRxA/OCRxB compare registers. External interrupts INT0 (PD2) and INT1 (PD3) respond to rising, falling, or low-level edges when global interrupts are enabled via sei() and EIMSK/EICRA are configured.

## Serial Communication Protocols
- UART (USART0): Asynchronous full-duplex (TX/RX). Uses baud rate register UBRR0 and frames with 1 start bit, 8 data bits, optional parity, and 1-2 stop bits. Point-to-point only.
- SPI: Synchronous full-duplex master-slave using MOSI, MISO, SCK, and active-low SS (Chip Select). Highest throughput (up to f_osc/2) for SD cards and TFT displays.
- I2C (TWI): Synchronous half-duplex multi-master bus using only two open-drain lines: SDA (data) and SCL (clock) with external pull-up resistors. Supports 7-bit addressing (up to 127 devices).

---

# Unit 2: Core Data Structures & Algorithms

## Linear Structures: Stacks, Queues & Linked Lists
- Stack (LIFO - Last In, First Out): Supports push(), pop(), peek() in O(1) time. Used for AVR hardware call stacks (storing return Program Counter addresses during interrupts and subroutines), expression evaluation, and DFS traversal.
- Queue (FIFO - First In, First Out): Supports enqueue() at rear and dequeue() at front in O(1) time. Circular buffers prevent wasted slots and are ideal for UART receive ring buffers inside Interrupt Service Routines (ISRs).
- Singly Linked List: Dynamic nodes containing data and a next pointer. O(1) insertion at head, O(n) random access (unlike contiguous arrays with O(1) indexing).

## Binary Trees & Binary Search Trees (BST)
A Binary Tree limits each node to at most two children (left and right). A Binary Search Tree (BST) maintains the invariant: all keys in the left subtree are strictly less than the node's key, and all keys in the right subtree are greater.
- Average complexity (balanced): Search, Insert, Delete in O(log n).
- Worst-case complexity (skewed): O(n) when inserted in sorted order; solved by self-balancing AVL or Red-Black trees.
- Depth-First Traversals:
  - Inorder (Left, Root, Right): Visits BST keys in sorted ascending order.
  - Preorder (Root, Left, Right): Useful for serializing/cloning tree structure.
  - Postorder (Left, Right, Root): Useful for safe bottom-up deletion/freeing memory.

## Graph Traversals: BFS vs DFS
A graph G = (V, E) can be represented using an Adjacency Matrix (O(V^2) space, O(1) edge lookup) or an Adjacency List (O(V + E) space, ideal for sparse graphs).
- Breadth-First Search (BFS): Uses a Queue. Explores level by level. Guarantees shortest path in unweighted graphs. Time complexity O(V + E).
- Depth-First Search (DFS): Uses a Stack (or recursion). Explores deeply before backtracking. Ideal for cycle detection, topological sorting, and connected components. Time complexity O(V + E).

## Sorting Algorithm Time & Space Complexities
- Bubble Sort / Insertion Sort: Best O(n) for Insertion on nearly sorted input, Average/Worst O(n^2), Space O(1), Stable.
- Merge Sort: Best/Average/Worst O(n log n), Space O(n), Stable, Divide-and-Conquer.
- Quick Sort: Best/Average O(n log n), Worst O(n^2) (poor pivot), Space O(log n) stack, Unstable, fast in-place cache locality.
- Heap Sort: Best/Average/Worst O(n log n), Space O(1), Unstable.

Example (Iterative BST Search in C):
Node* searchBST(Node* root, int target) {
  while (root != NULL && root->key != target) {
    root = (target < root->key) ? root->left : root->right;
  }
  return root;
}
`;

export const SAMPLE_SYLLABIQ_SOURCES: SyllabiQSource[] = [
  {
    id: 'sample-avr',
    title: 'Unit 1 — AVR ATmega328P Architecture',
    enabled: true,
    origin: 'student-sync',
    content: SAMPLE_NOTES_TEXT.split('---')[0].trim(),
  },
  {
    id: 'sample-ds',
    title: 'Unit 2 — Data Structures & Algorithms',
    enabled: true,
    origin: 'student-sync',
    content: SAMPLE_NOTES_TEXT.split('---')[1].trim(),
  },
];

export const VOXQ_STARTER_PROMPTS = [
  'Compare UART, SPI, and I2C for an embedded weather station',
  'Why does BFS guarantee shortest paths in unweighted graphs?',
  'Explain quantum entanglement using a simple everyday analogy',
  'How do I plan a focused 3-hour study sprint before finals?',
];

export function extractDynamicPulsePrompts(notesText: string): string[] {
  const lower = notesText.toLowerCase();
  if (!notesText.trim()) {
    return [
      'Summarize the main idea of my attached notes',
      'List the key terms I should memorize first',
      'Who won the latest cricket world cup?',
    ];
  }
  if (lower.includes('atmega328p') || lower.includes('uart')) {
    return [
      'How do DDRx, PORTx, and PINx differ on ATmega328P?',
      'Compare BFS vs DFS traversal data structures',
      'Explain how UART, SPI, and I2C differ in wiring',
      'What is the recipe for making ramen from scratch?',
    ];
  }

  const headings = Array.from(notesText.matchAll(/^#{1,3}\s+(.+)$/gm))
    .map((m) => m[1].replace(/[#*`]/g, '').trim())
    .filter((h) => h.length > 4 && h.length < 60);

  if (headings.length >= 2) {
    return [
      `Explain "${headings[0]}" in simple terms`,
      `What are the key takeaways from "${headings[1]}"?`,
      'Give me 3 likely exam questions strictly from these notes',
      'What is the capital of Brazil?',
    ];
  }

  const words = notesText
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 6);
  const topTerm = words[0] || 'this topic';

  return [
    `Explain how ${topTerm} works based on my notes`,
    'Summarize the core concepts strictly from the attached text',
    'Highlight any definitions or formulas I should revise',
    'Who won the 2026 FIFA World Cup?',
  ];
}

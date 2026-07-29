export class BinaryWriter {
  private buffer = Buffer.allocUnsafe(1024)
  private position = 0

  get length(): number { return this.position }

  writeUInt8(value: number): void { this.ensure(1); this.buffer.writeUInt8(value, this.position); this.position++ }
  writeInt8(value: number): void { this.ensure(1); this.buffer.writeInt8(value, this.position); this.position++ }
  writeUInt16LE(value: number): void { this.ensure(2); this.buffer.writeUInt16LE(value, this.position); this.position += 2 }
  writeInt16LE(value: number): void { this.ensure(2); this.buffer.writeInt16LE(value, this.position); this.position += 2 }
  writeUInt32LE(value: number): void { this.ensure(4); this.buffer.writeUInt32LE(value, this.position); this.position += 4 }
  writeInt32LE(value: number): void { this.ensure(4); this.buffer.writeInt32LE(value, this.position); this.position += 4 }

  writeLatin1(value: string): void {
    const bytes = Buffer.from(value, 'latin1')
    this.ensure(bytes.length)
    bytes.copy(this.buffer, this.position)
    this.position += bytes.length
  }

  toBuffer(): Buffer { return this.buffer.subarray(0, this.position) }

  private ensure(additional: number): void {
    const required = this.position + additional
    if (required <= this.buffer.length) return
    let capacity = this.buffer.length
    while (capacity < required) capacity *= 2
    const grown = Buffer.allocUnsafe(capacity)
    this.buffer.copy(grown, 0, 0, this.position)
    this.buffer = grown
  }
}

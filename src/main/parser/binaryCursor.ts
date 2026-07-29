export class BinaryCursor {
  private position = 0

  constructor(
    private readonly buffer: Buffer,
    readonly baseOffset = 0
  ) {
    if (!Number.isInteger(baseOffset) || baseOffset < 0) {
      throw new Error(`Cursor base offset must be a non-negative integer; received ${baseOffset}.`)
    }
  }

  get offset(): number {
    return this.baseOffset + this.position
  }

  get remaining(): number {
    return this.buffer.length - this.position
  }

  readUInt8(context: string): number {
    this.require(1, context)
    return this.buffer[this.position++]!
  }

  readInt8(context: string): number {
    this.require(1, context)
    const value = this.buffer.readInt8(this.position)
    this.position += 1
    return value
  }

  readUInt16LE(context: string): number {
    this.require(2, context)
    const value = this.buffer.readUInt16LE(this.position)
    this.position += 2
    return value
  }

  readInt16LE(context: string): number {
    this.require(2, context)
    const value = this.buffer.readInt16LE(this.position)
    this.position += 2
    return value
  }

  readUInt32LE(context: string): number {
    this.require(4, context)
    const value = this.buffer.readUInt32LE(this.position)
    this.position += 4
    return value
  }

  readInt32LE(context: string): number {
    this.require(4, context)
    const value = this.buffer.readInt32LE(this.position)
    this.position += 4
    return value
  }

  readLatin1(length: number, context: string): string {
    if (!Number.isInteger(length) || length < 0) {
      throw new Error(`${context} length must be a non-negative integer; received ${length}.`)
    }
    this.require(length, context)
    const value = this.buffer.toString('latin1', this.position, this.position + length)
    this.position += length
    return value
  }

  private require(length: number, context: string): void {
    if (length > this.remaining) {
      throw new Error(`${context} is truncated at byte ${this.offset}: requires ${length} bytes, ${this.remaining} remain.`)
    }
  }
}

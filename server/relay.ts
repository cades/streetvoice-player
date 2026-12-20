// Does what `nc -U` does, for systems whose nc lacks it.
import { connect } from 'node:net'

const line = connect(process.argv[2] ?? '')
process.stdin.pipe(line).pipe(process.stdout)
line.on('close', () => process.exit(0))
line.on('error', () => process.exit(1))

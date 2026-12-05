import assert from 'node:assert/strict'
import { evaluateCalculatorExpression } from './calculator.js'

assert.equal(evaluateCalculatorExpression('12 + 3 * 4'), 24)
assert.equal(evaluateCalculatorExpression('(12 + 3) * 4'), 60)
assert.equal(evaluateCalculatorExpression('25% * 80'), 20)
assert.equal(evaluateCalculatorExpression('-2.5 + 0.5'), -2)
assert.throws(() => evaluateCalculatorExpression('3 / 0'), /nol/)
assert.throws(() => evaluateCalculatorExpression('1 +'), /Angka/)
assert.throws(() => evaluateCalculatorExpression('2 ** 3'))
console.log('Calculator parser tests passed.')

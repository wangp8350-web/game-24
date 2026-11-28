/*
 * 24-point game core.
 * Pure JavaScript, no dependencies. Loadable as a classic script or a Node module.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.Game24Core = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TARGET = 24;

  /* ------------------------------ fractions ------------------------------ */

  function gcd(a, b) {
    a = Math.abs(a);
    b = Math.abs(b);
    while (b) {
      const t = a % b;
      a = b;
      b = t;
    }
    return a || 1;
  }

  function fraction(numerator, denominator) {
    if (denominator === undefined) denominator = 1;
    if (denominator === 0) return null;
    if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
      throw new Error("Number out of safe range");
    }
    if (denominator < 0) {
      numerator = -numerator;
      denominator = -denominator;
    }
    const divisor = gcd(numerator, denominator);
    return { n: numerator / divisor, d: denominator / divisor };
  }

  function add(a, b) {
    return fraction(a.n * b.d + b.n * a.d, a.d * b.d);
  }

  function subtract(a, b) {
    return fraction(a.n * b.d - b.n * a.d, a.d * b.d);
  }

  function multiply(a, b) {
    return fraction(a.n * b.n, a.d * b.d);
  }

  function divide(a, b) {
    if (b.n === 0) return null;
    return fraction(a.n * b.d, a.d * b.n);
  }

  function negate(a) {
    return fraction(-a.n, a.d);
  }

  function isTarget(value) {
    return value.n === TARGET && value.d === 1;
  }

  function formatFraction(value) {
    return value.d === 1 ? String(value.n) : value.n + "/" + value.d;
  }

  function approximate(value) {
    const number = value.n / value.d;
    return Number(number.toFixed(2)).toString();
  }

  /* ------------------------------ errors -------------------------------- */

  function gameError(code, message, extra) {
    const error = {
      __gameError: true,
      code: code,
      message: message,
    };
    if (extra) {
      Object.keys(extra).forEach(function (key) {
        error[key] = extra[key];
      });
    }
    return error;
  }

  const ERROR_TITLES = {
    EMPTY: "先写一个算式",
    UNSUPPORTED: "有无法识别的符号",
    SYNTAX: "算式写得不太对",
    CARD_USAGE: "牌用得不对",
    DIV_ZERO: "除数不能为零",
    WRONG_RESULT: "还不是 24",
  };

  function errorResult(code, message, extra) {
    const result = {
      ok: false,
      code: code,
      title: ERROR_TITLES[code] || "再检查一下",
      message: message,
    };
    if (extra) {
      Object.keys(extra).forEach(function (key) {
        result[key] = extra[key];
      });
    }
    return result;
  }

  /* ---------------------------- normalisation ---------------------------- */

  const SYMBOL_MAP = {
    "×": "*",
    "✕": "*",
    "✖": "*",
    "╳": "*",
    "＊": "*",
    x: "*",
    X: "*",
    "÷": "/",
    "／": "/",
    "−": "-",
    "–": "-",
    "—": "-",
    "﹣": "-",
    "＋": "+",
    "（": "(",
    "）": ")",
  };

  function normalizeExpression(input) {
    const text = String(input == null ? "" : input);
    let output = "";
    for (const char of text) {
      if (Object.prototype.hasOwnProperty.call(SYMBOL_MAP, char)) {
        output += SYMBOL_MAP[char];
      } else if (char >= "０" && char <= "９") {
        output += String.fromCharCode(char.charCodeAt(0) - 0xfee0);
      } else {
        output += char;
      }
    }
    return output.trim();
  }

  /* ------------------------------ tokenizer ------------------------------ */

  function tokenize(source) {
    const tokens = [];
    let index = 0;

    while (index < source.length) {
      const char = source[index];

      if (/\s/.test(char)) {
        index += 1;
        continue;
      }

      if (char >= "0" && char <= "9") {
        let end = index + 1;
        while (end < source.length && source[end] >= "0" && source[end] <= "9") {
          end += 1;
        }
        tokens.push({
          type: "number",
          value: Number(source.slice(index, end)),
          raw: source.slice(index, end),
          pos: index,
        });
        index = end;
        continue;
      }

      if (char === "+" || char === "-" || char === "*" || char === "/") {
        tokens.push({ type: "operator", value: char, pos: index });
        index += 1;
        continue;
      }

      if (char === "(") {
        tokens.push({ type: "leftParen", value: char, pos: index });
        index += 1;
        continue;
      }

      if (char === ")") {
        tokens.push({ type: "rightParen", value: char, pos: index });
        index += 1;
        continue;
      }

      throw gameError(
        "UNSUPPORTED",
        "符号「" + char + "」不能用在算式里。只能用数字、" +
          "+ − × ÷ 和括号。",
        { position: index }
      );
    }

    return tokens;
  }

  /* -------------------------------- parser ------------------------------- */

  function displayOperator(operator) {
    if (operator === "*") return "×";
    if (operator === "/") return "÷";
    if (operator === "-") return "−";
    return operator;
  }

  function parseExpression(source) {
    const tokens = tokenize(source);
    let index = 0;
    const openParens = [];

    function peek() {
      return tokens[index] || null;
    }

    function consume() {
      return tokens[index++];
    }

    function syntax(message, position) {
      throw gameError("SYNTAX", message, { position: position });
    }

    function atEndMessage() {
      if (openParens.length > 0) {
        return "算式还没有写完，而且有左括号没有闭合。";
      }
      return "算式还没有写完，请补上一个数字。";
    }

    function parsePrimary() {
      const token = peek();

      if (!token) {
        syntax(atEndMessage(), source.length);
      }

      if (token.type === "number") {
        consume();
        return {
          type: "number",
          value: token.value,
          raw: token.raw,
          pos: token.pos,
        };
      }

      if (token.type === "leftParen") {
        openParens.push(token.pos);
        consume();

        const next = peek();
        if (!next) {
          syntax("左括号后面没有内容，还少一个右括号。", token.pos);
        }
        if (next.type === "rightParen") {
          syntax("括号里是空的，需要写一个算式。", next.pos);
        }

        const inner = parseSum();
        const closing = peek();
        if (!closing) {
          syntax("括号没有配对，还少一个右括号。", token.pos);
        }
        if (closing.type !== "rightParen") {
          syntax("这里应该是一个右括号。", closing.pos);
        }

        openParens.pop();
        consume();
        return inner;
      }

      if (token.type === "rightParen") {
        syntax("这里多了一个右括号。", token.pos);
      }

      if (token.type === "operator") {
        syntax(
          "运算符「" + displayOperator(token.value) + "」前面缺少数字。",
          token.pos
        );
      }

      syntax("这个位置缺少数字。", token.pos);
    }

    function parseUnary() {
      const token = peek();
      if (
        token &&
        token.type === "operator" &&
        (token.value === "+" || token.value === "-")
      ) {
        consume();
        return {
          type: "unary",
          op: token.value,
          operand: parseUnary(),
          pos: token.pos,
        };
      }
      return parsePrimary();
    }

    function parseTerm() {
      let node = parseUnary();

      while (peek() && peek().type === "operator" &&
        (peek().value === "*" || peek().value === "/")) {
        const operator = consume();
        const right = parseUnary();
        node = {
          type: "binary",
          op: operator.value,
          left: node,
          right: right,
          pos: operator.pos,
        };
      }

      return node;
    }

    function parseSum() {
      let node = parseTerm();

      while (peek() && peek().type === "operator" &&
        (peek().value === "+" || peek().value === "-")) {
        const operator = consume();
        const right = parseTerm();
        node = {
          type: "binary",
          op: operator.value,
          left: node,
          right: right,
          pos: operator.pos,
        };
      }

      return node;
    }

    const ast = parseSum();
    const leftover = peek();

    if (leftover) {
      if (leftover.type === "rightParen") {
        syntax("这里多了一个右括号。", leftover.pos);
      }
      if (leftover.type === "number" || leftover.type === "leftParen") {
        syntax("两个数字或括号之间缺少运算符。", leftover.pos);
      }
      if (leftover.type === "operator") {
        syntax(
          "运算符「" + displayOperator(leftover.value) + "」后面缺少数字。",
          leftover.pos
        );
      }
      syntax("算式里还有多余的内容。", leftover.pos);
    }

    return ast;
  }

  /* --------------------------- card usage check -------------------------- */

  function collectNumbers(node, counts) {
    if (node.type === "number") {
      counts.set(node.value, (counts.get(node.value) || 0) + 1);
      return;
    }
    if (node.type === "unary") {
      collectNumbers(node.operand, counts);
      return;
    }
    if (node.type === "binary") {
      collectNumbers(node.left, counts);
      collectNumbers(node.right, counts);
    }
  }

  function validateCardUsage(cards, ast) {
    const expected = new Map();
    cards.forEach(function (card) {
      expected.set(card, (expected.get(card) || 0) + 1);
    });

    const used = new Map();
    collectNumbers(ast, used);

    const unknown = [];
    const tooMany = [];
    const missing = [];

    used.forEach(function (count, value) {
      if (!expected.has(value)) {
        unknown.push(value);
      }
    });

    expected.forEach(function (expectedCount, value) {
      const usedCount = used.get(value) || 0;

      if (usedCount > expectedCount) {
        if (expectedCount === 1) {
          tooMany.push("牌 " + value + " 只能用一次，你用了 " + usedCount + " 次");
        } else {
          tooMany.push(
            "牌 " + value + " 这一手只有 " + expectedCount + " 张，你用了 " +
              usedCount + " 次"
          );
        }
      } else if (usedCount < expectedCount) {
        for (let i = 0; i < expectedCount - usedCount; i += 1) {
          missing.push(String(value));
        }
      }
    });

    const problems = [];

    if (unknown.length > 0) {
      problems.push(
        "算式里出现了这一手没有的数字 " + unknown.sort(function (a, b) {
          return a - b;
        }).join("、")
      );
    }
    if (tooMany.length > 0) {
      problems.push(tooMany.join("，"));
    }
    if (missing.length > 0) {
      problems.push("还有 " + missing.join("、") + " 没有用到");
    }

    if (problems.length === 0) return null;

    return errorResult("CARD_USAGE", problems.join("；") + "。");
  }

  /* ----------------------------- evaluation ------------------------------ */

  function evaluateAst(node) {
    if (node.type === "number") {
      return fraction(node.value, 1);
    }

    if (node.type === "unary") {
      const value = evaluateAst(node.operand);
      return node.op === "-" ? negate(value) : value;
    }

    if (node.type === "binary") {
      const left = evaluateAst(node.left);
      const right = evaluateAst(node.right);

      if (node.op === "+") return add(left, right);
      if (node.op === "-") return subtract(left, right);
      if (node.op === "*") return multiply(left, right);
      if (node.op === "/") {
        const quotient = divide(left, right);
        if (!quotient) {
          throw gameError(
            "DIV_ZERO",
            "算式里有除以 0 的部分，除数不能是 0。换一种算法试试。",
            { position: node.pos }
          );
        }
        return quotient;
      }
    }

    throw new Error("Unknown expression node");
  }

  function checkAnswer(expression, cards) {
    const normalized = normalizeExpression(expression);

    if (!normalized) {
      return errorResult("EMPTY", "输入框里还是空的，先写下你的算式。");
    }

    let ast;
    try {
      ast = parseExpression(normalized);
    } catch (error) {
      if (error && error.__gameError) {
        return errorResult(error.code, error.message, {
          position: error.position,
        });
      }
      throw error;
    }

    const usageError = validateCardUsage(cards, ast);
    if (usageError) return usageError;

    let value;
    try {
      value = evaluateAst(ast);
    } catch (error) {
      if (error && error.__gameError) {
        return errorResult(error.code, error.message, {
          position: error.position,
        });
      }
      throw error;
    }

    if (isTarget(value)) {
      return {
        ok: true,
        code: "SUCCESS",
        title: "正好 24！",
        message: "漂亮，四张牌都用上了。",
        value: value,
      };
    }

    let message;
    if (value.d === 1) {
      if (value.n > TARGET) {
        message =
          "当前结果是 " + value.n + "，比 24 多了 " + (value.n - TARGET) +
          "。调整一下运算或括号吧。";
      } else {
        message =
          "当前结果是 " + value.n + "，离 24 还差 " + (TARGET - value.n) +
          "。再试试。";
      }
    } else {
      message =
        "当前结果是 " + formatFraction(value) + "（约 " +
        approximate(value) + "），还不是 24。";
    }

    return errorResult("WRONG_RESULT", message, { value: value });
  }

  /* ------------------------------- solver -------------------------------- */

  function combineItems(left, right, operator) {
    let value;
    if (operator === "+") value = add(left.value, right.value);
    else if (operator === "-") value = subtract(left.value, right.value);
    else if (operator === "*") value = multiply(left.value, right.value);
    else if (operator === "/") value = divide(left.value, right.value);

    if (!value) return null;

    const precedence = operator === "+" || operator === "-" ? 1 : 2;
    const leftText =
      left.precedence < precedence ? "(" + left.text + ")" : left.text;

    let rightNeedsParens = right.precedence < precedence;
    if (
      (operator === "-" || operator === "/") &&
      right.precedence === precedence
    ) {
      rightNeedsParens = true;
    }
    const rightText = rightNeedsParens ? "(" + right.text + ")" : right.text;

    return {
      value: value,
      text: leftText + " " + displayOperator(operator) + " " + rightText,
      precedence: precedence,
    };
  }

  function combinePair(left, right) {
    const candidates = [
      combineItems(left, right, "+"),
      combineItems(left, right, "-"),
      combineItems(right, left, "-"),
      combineItems(left, right, "*"),
      combineItems(left, right, "/"),
      combineItems(right, left, "/"),
    ];
    return candidates.filter(Boolean);
  }

  function searchSolution(items) {
    if (items.length === 1) {
      return isTarget(items[0].value) ? items[0] : null;
    }

    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const rest = items.filter(function (_, index) {
          return index !== i && index !== j;
        });

        const candidates = combinePair(items[i], items[j]);
        for (const candidate of candidates) {
          const solved = searchSolution(rest.concat([candidate]));
          if (solved) return solved;
        }
      }
    }

    return null;
  }

  function solveNumbers(numbers) {
    if (!Array.isArray(numbers) || numbers.length === 0) return null;

    const items = numbers.map(function (number) {
      return {
        value: fraction(number, 1),
        text: String(number),
        precedence: 3,
      };
    });

    const solved = searchSolution(items);
    return solved ? solved.text : null;
  }

  function randomRank(random) {
    const value = Math.floor(random() * 13) + 1;
    return Math.max(1, Math.min(13, value));
  }

  function makePuzzle(random) {
    const rng = typeof random === "function" ? random : Math.random;

    for (let attempt = 0; attempt < 250; attempt += 1) {
      const values = [
        randomRank(rng),
        randomRank(rng),
        randomRank(rng),
        randomRank(rng),
      ];
      if (solveNumbers(values)) return values;
    }

    // Practically unreachable, but guarantees the game can always start.
    return [4, 6, 1, 1];
  }

  return {
    TARGET: TARGET,
    normalizeExpression: normalizeExpression,
    checkAnswer: checkAnswer,
    solveNumbers: solveNumbers,
    makePuzzle: makePuzzle,
    formatFraction: formatFraction,
  };
});

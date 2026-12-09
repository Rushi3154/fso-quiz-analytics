/**
 * Parses stored correct_option string (e.g. "2", "[0,2]", "0,2") into an array of integer indices.
 */
function parseCorrectOptions(correctOption) {
  if (Array.isArray(correctOption)) {
    return correctOption.map(Number).filter(Number.isInteger);
  }
  if (typeof correctOption === 'number') {
    return Number.isInteger(correctOption) ? [correctOption] : [];
  }
  const str = String(correctOption ?? '').trim();
  if (!str) return [];

  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.map(Number).filter(Number.isInteger);
      }
    } catch {
      // fall through
    }
  }

  if (str.includes(',')) {
    return str
      .split(',')
      .map((s) => Number(s.trim()))
      .filter(Number.isInteger);
  }

  const num = Number(str);
  return Number.isInteger(num) ? [num] : [];
}

/**
 * Serializes a single index or array of indices for DB storage.
 */
function serializeCorrectOption(answer) {
  if (Array.isArray(answer)) {
    const clean = [...new Set(answer.map(Number).filter(Number.isInteger))];
    if (clean.length === 1) return String(clean[0]);
    return JSON.stringify(clean);
  }
  return String(Number(answer));
}

/**
 * Checks if a user's selected_option index is valid against the question's correct_option.
 */
function isResponseCorrect(selectedOption, correctOption) {
  if (selectedOption === null || selectedOption === undefined) return false;
  const accepted = parseCorrectOptions(correctOption);
  return accepted.includes(Number(selectedOption));
}

/**
 * Computes authoritative attempt metrics on the server.
 */
function computeAttemptMetrics(responses, positiveMarks = 1, negativeMarks = 0.25) {
  let correctCount = 0;
  let incorrectCount = 0;
  let skippedCount = 0;
  let totalTimeSeconds = 0;

  const evaluated = responses.map((resp) => {
    const timeSec = Math.max(0, Math.round(Number(resp.time_spent_seconds) || 0));
    totalTimeSeconds += timeSec;

    if (resp.selected_option === null || resp.selected_option === undefined) {
      skippedCount += 1;
      return { id: resp.id, is_correct: null };
    }

    const correct = isResponseCorrect(resp.selected_option, resp.question.correct_option);
    if (correct) {
      correctCount += 1;
    } else {
      incorrectCount += 1;
    }
    return { id: resp.id, is_correct: correct };
  });

  const totalQuestions = responses.length;
  const attempted = correctCount + incorrectCount;
  const totalScore = Number(
    (correctCount * positiveMarks - incorrectCount * negativeMarks).toFixed(2)
  );
  const maxScore = Number((totalQuestions * positiveMarks).toFixed(2));
  const accuracyPercentage =
    attempted > 0 ? Number(((correctCount / attempted) * 100).toFixed(2)) : 0;

  return {
    evaluated,
    correct_count: correctCount,
    incorrect_count: incorrectCount,
    skipped_count: skippedCount,
    total_score: totalScore,
    max_score: maxScore,
    accuracy_percentage: accuracyPercentage,
    total_time_seconds: totalTimeSeconds,
  };
}

module.exports = {
  parseCorrectOptions,
  serializeCorrectOption,
  isResponseCorrect,
  computeAttemptMetrics,
};

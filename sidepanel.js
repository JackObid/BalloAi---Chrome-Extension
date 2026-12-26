(function () {
  'use strict';

  const analyticsData = {
    timeSpent: 0,
    interactions: {
      takeaways: 0,
      memoryCues: 0,
      relatedConcepts: 0,
      quizQuestions: 0
    }
  };

  let readingStartTime = Date.now();
  let breakReminderShown = false;
  let currentRequestId = 0;

  function setList(id, items) {
    const element = document.getElementById(id);
    if (!element) return;
    element.replaceChildren();
    items.forEach((item) => {
      const li = document.createElement('li');
      li.textContent = item;
      element.appendChild(li);
    });
  }

  function trackInteraction(section) {
    if (Object.prototype.hasOwnProperty.call(analyticsData.interactions, section)) {
      analyticsData.interactions[section]++;
      displayAnalytics();
    }
  }

  function displayAnalytics() {
    analyticsData.timeSpent = (Date.now() - readingStartTime) / 1000;
    const element = document.getElementById('reading-analytics');
    if (!element) return;
    element.replaceChildren();

    [
      `Time Spent Reading: ${analyticsData.timeSpent.toFixed(2)} seconds`,
      `Key Takeaways Interactions: ${analyticsData.interactions.takeaways}`,
      `Memory Cues Interactions: ${analyticsData.interactions.memoryCues}`,
      `Related Concepts Interactions: ${analyticsData.interactions.relatedConcepts}`,
      `Quiz Questions Interactions: ${analyticsData.interactions.quizQuestions}`
    ].forEach((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      element.appendChild(p);
    });
  }

  function extractKeyTakeaways(summary) {
    const sentences = (summary.match(/[^.!?]+[.!?]?/g) || [])
      .map((sentence) => sentence.trim())
      .filter(Boolean);
    return sentences.slice(0, 3);
  }

  function generateMemoryCues(summary) {
    const keywords = summary.toLowerCase().match(/\b[a-z][a-z'-]{4,}\b/g) || [];
    const stopWords = new Set(['about', 'these', 'their', 'which', 'where', 'while', 'there', 'would', 'could', 'should']);
    const uniqueKeywords = [...new Set(keywords)]
      .filter((word) => !stopWords.has(word))
      .slice(0, 3);

    if (!uniqueKeywords.length) {
      return ['Turn the main idea into a short phrase or mental image to remember it.'];
    }

    return uniqueKeywords.map((keyword) =>
      `Remember "${keyword}" by linking it to a vivid image or a personal example.`
    );
  }

  function generateQuizQuestions(summary) {
    return extractKeyTakeaways(summary).map((sentence) => ({
      question: `Which key point is described by: "${sentence.trim().replace(/[.!?]+$/, '')}"?`,
      answer: sentence.trim()
    }));
  }

  function displayQuiz(questions) {
    const list = document.getElementById('quiz-questions');
    if (!list) return;
    list.replaceChildren();

    questions.forEach((question, index) => {
      const li = document.createElement('li');
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      const answer = document.createElement('p');
      summary.textContent = `${index + 1}. ${question.question}`;
      answer.textContent = `Answer: ${question.answer}`;
      details.append(summary, answer);
      li.appendChild(details);
      list.appendChild(li);
    });
  }

  function saveSummary(summary) {
    chrome.storage.local.get({ notes: [], lastHighlightedNote: '' }, (data) => {
      const sourceNotes = data.lastHighlightedNote
        ? [`Selected text: ${data.lastHighlightedNote}`, `Summary: ${summary}`]
        : [`Summary: ${summary}`];
      const updatedNotes = [...data.notes, ...sourceNotes].slice(-10);

      chrome.storage.local.set({ notes: updatedNotes }, () => {
        const textarea = document.getElementById('notes-textarea');
        if (textarea) textarea.value = updatedNotes.join('\n\n');
      });
    });
  }

  function analyzeEmotion(text) {
    const positiveWords = new Set(['happy', 'great', 'excellent', 'positive', 'success', 'love', 'good']);
    const negativeWords = new Set(['sad', 'bad', 'terrible', 'negative', 'failure', 'hate', 'poor']);
    let score = 0;

    (text.toLowerCase().match(/\b[\w'-]+\b/g) || []).forEach((word) => {
      if (positiveWords.has(word)) score++;
      if (negativeWords.has(word)) score--;
    });

    const emotionElement = document.getElementById('emotion-analysis');
    if (!emotionElement) return;
    emotionElement.className = '';
    if (score > 0) {
      emotionElement.textContent = 'Positive';
      emotionElement.className = 'positive';
    } else if (score < 0) {
      emotionElement.textContent = 'Negative';
      emotionElement.className = 'negative';
    } else {
      emotionElement.textContent = 'Neutral';
    }
  }

  function generateResearchLinks(text) {
    const section = document.getElementById('research-links');
    if (!section) return;
    section.replaceChildren();

    [
      ['Google', `https://www.google.com/search?q=${encodeURIComponent(text)}`],
      ['Wikipedia', `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(text)}`]
    ].forEach(([label, url]) => {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = label;
      li.appendChild(link);
      section.appendChild(li);
    });
  }

  async function fetchRelatedConcepts(text) {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(text)}&format=json&origin=*`;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Wikipedia request failed: ${response.status}`);
      const data = await response.json();
      return (data.query?.search || []).slice(0, 5).map((result) => result.title);
    } catch (error) {
      console.warn(error);
      return [];
    }
  }

  async function chromeAISummarizeText(textToSummarize) {
    const requestId = ++currentRequestId;
    const summaryElement = document.getElementById('summarization-text');
    const cleanText = (textToSummarize || '').trim();

    if (!cleanText) {
      if (summaryElement) summaryElement.textContent = 'No text selected.';
      return;
    }

    if (summaryElement) summaryElement.textContent = 'Summarizing...';

    try {
      const summarizerApi = globalThis.Summarizer || globalThis.ai?.summarizer;
      if (!summarizerApi) {
        throw new Error('The Chrome Summarizer API is not available.');
      }

      const availability = typeof summarizerApi.availability === 'function'
        ? await summarizerApi.availability({
            type: 'key-points',
            format: 'plain-text',
            length: 'medium'
          })
        : (await summarizerApi.capabilities()).available;

      if (availability === 'no' || availability === 'unavailable') {
        throw new Error('The Summarizer API is not supported or enabled.');
      }

      const summarizer = await summarizerApi.create({
        type: 'key-points',
        format: 'plain-text',
        length: 'medium'
      });
      const summary = await summarizer.summarize(cleanText);

      if (requestId !== currentRequestId) return;
      if (!summary) {
        if (summaryElement) summaryElement.textContent = 'No summary generated.';
        return;
      }

      if (summaryElement) summaryElement.textContent = summary;
      saveSummary(summary);
      analyzeEmotion(summary);
      generateResearchLinks(summary);

      const takeaways = extractKeyTakeaways(summary);
      setList('key-takeaways', takeaways);
      trackInteraction('takeaways');

      setList('memory-cues', generateMemoryCues(summary));
      trackInteraction('memoryCues');

      const relatedConcepts = await fetchRelatedConcepts(summary);
      if (requestId === currentRequestId) {
        setList(
          'related-concepts',
          relatedConcepts.length ? relatedConcepts : ['No related concepts found.']
        );
        trackInteraction('relatedConcepts');

        displayQuiz(generateQuizQuestions(summary));
        trackInteraction('quizQuestions');
      }

      summarizer.destroy?.();
    } catch (error) {
      if (requestId !== currentRequestId) return;
      console.error(error);
      if (summaryElement) {
        summaryElement.textContent = `Unable to summarize: ${error.message || 'Unknown error'}`;
      }
    }
  }

  function initializeSummarization() {
    chrome.storage.local.get(
      { lastTextToSummarize: '', notes: [] },
      ({ lastTextToSummarize, notes }) => {
      const textarea = document.getElementById('notes-textarea');
      if (textarea) textarea.value = (notes || []).join('\n\n');
      if (lastTextToSummarize) {
        chromeAISummarizeText(lastTextToSummarize);
      }
      }
    );
  }

  chrome.storage.local.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.lastTextToSummarize) {
      chromeAISummarizeText(changes.lastTextToSummarize.newValue);
    }

    if (changes.notes) {
      const textarea = document.getElementById('notes-textarea');
      if (textarea) {
        textarea.value = (changes.notes.newValue || []).join('\n\n');
      }
    }
  });

  const notesTextarea = document.getElementById('notes-textarea');
  notesTextarea?.addEventListener('input', (event) => {
    chrome.storage.local.set({
      notes: event.target.value.split(/\n{2,}/).filter((note) => note.trim())
    });
  });

  window.addEventListener('scroll', () => {
    displayAnalytics();
    const timeSpentSeconds = (Date.now() - readingStartTime) / 1000;
    if (timeSpentSeconds > 1200 && !breakReminderShown) {
      breakReminderShown = true;
      alert('Consider taking a break!');
    }
  }, { passive: true });

  setInterval(displayAnalytics, 5000);
  initializeSummarization();
  displayAnalytics();
})();

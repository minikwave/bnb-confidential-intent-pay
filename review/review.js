'use strict';
// All displayed scenarios come from a local, generated file. Nothing is posted.
(() => {
  const id = name => document.getElementById(name);
  const make = (tag, text, className) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (className) e.className = className;
    return e;
  };
  function choices(target, items, choose) {
    target.replaceChildren(...items.map((item, i) => {
      const button = make('button', item.label);
      button.type = 'button';
      button.addEventListener('click', () => choose(i));
      return button;
    }));
  }
  function mark(target, index) {
    Array.from(target.children).forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  }
  function renderComparison(item) {
    const panel = id('comparison');
    panel.replaceChildren();
    panel.hidden = !item.anchor;
    if (panel.hidden) return;
    const context = make('div', null, 'pool-meta');
    const block = make('a', 'BSC block ' + item.block.toLocaleString('en-US') + ' ↗');
    block.href = (item.hold ? 'https://testnet.bscscan.com/block/' : 'https://bscscan.com/block/') + item.block;
    block.target = '_blank';
    block.rel = 'noopener noreferrer';
    context.append(make('strong', item.hold ? 'Testnet · Saved reads' : 'Saved reads'), block);
    panel.append(context);
    const amount = (unit, value) => {
      const row = make('div', null, 'pool-value');
      row.append(make('span', unit), make('b', value));
      return row;
    };
    if (item.hold) {
      const row = item.hold;
      panel.append(amount('USDC · base units',row.quantity),
        make('div','Clearing digest · SHA-256','hash-label'),
        make('code',row.clearingDigest,'digest'),
        make('strong',(row.matchesFixture ? 'Match' : 'Mismatch') + ' · HOLD (' + row.verdict + ') · Release denied',
          row.matchesFixture ? 'pool-result' : 'pool-result mismatch'));
    } else if (item.preview) {
      const options = make('div', null, 'toolbar');
      options.setAttribute('role', 'group');
      options.setAttribute('aria-label', 'Compare recorded aToken inputs');
      const values = make('div');
      values.setAttribute('aria-live', 'polite');
      function preview(i) {
        mark(options, i);
        const row = item.preview[i];
        values.replaceChildren(amount('aTokens in', row.input), amount('ppUSDT shares', row.shares),
          make('strong', row.result, 'pool-result'));
      }
      choices(options, item.preview, preview);
      preview(0);
      panel.append(options, values);
    } else {
      for (const [name, value] of item.quotes) panel.append(amount(name + ' · USDT', value));
      panel.append(make('strong', 'Both quote the same input for 10 ppUSDT shares', 'pool-result'));
    }
  }
  function showGroup(index, initial = 0) {
    const group = reviewCases[index];
    id('network').textContent = (group.id === 'testnet' ? 'BSC testnet · 97' : 'BSC · 56') + '  /  Recorded evidence';
    id('deployment').hidden = !group.links;
    id('deployment').replaceChildren(...(group.links || []).map(([label, href]) => {
      const link = make('a', label);
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return link;
    }));
    mark(id('groups'), index);
    function showCase(selected) {
      const item = group.cases[selected];
      id('question').textContent = item.question || group.question;
      mark(id('choices'), selected);
      renderComparison(item);
      id('steps').replaceChildren(...item.steps.map(([title, detail], i) => {
        const line = make('div', null, 'step');
        const number = make('span', '0' + (i + 1), 'num');
        const body = make('div');
        body.append(make('h3', title), make('p', detail));
        line.append(number, body);
        return line;
      }));
      id('sources').replaceChildren(make('span','Evidence','label'), ...group.files.map(([label, path]) => {
        const link = make('a', label + ' ↗');
        link.href = '../evidence/' + path + '.json';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        return link;
      }));
      id('verdict').textContent = item.verdict;
      id('why').textContent = item.why;
      id('measure').textContent = item.measure;
      id('detail').textContent = group.boundary;
    }
    choices(id('choices'), group.cases, i => {
      if (group.id === 'pool' || group.id === 'testnet') history.replaceState(null, '', '#' + (group.cases[i].anchor || group.id));
      showCase(i);
    });
    showCase(initial);
  }
  choices(id('groups'), reviewCases, i => {
    history.replaceState(null, '', '#' + reviewCases[i].id);
    showGroup(i);
  });
  function fromURL() {
    const slug = location.hash.slice(1);
    const index = Math.max(0, reviewCases.findIndex(g => g.id === slug || g.cases.some(c => c.anchor === slug)));
    showGroup(index, Math.max(0, reviewCases[index].cases.findIndex(c => c.anchor === slug)));
  }
  window.addEventListener('hashchange', fromURL);
  fromURL();
})();

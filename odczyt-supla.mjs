const directLinkPattern = /^https:\/\/(svr[0-9]+\.supla\.org)\/direct\/([1-9][0-9]*)\/([a-zA-Z0-9._~-]+)(?:\/read)?(?:\?format=json)?$/;
const privateLinkPattern = /(?:https:\/\/svr[0-9]+\.supla\.org)?\/direct\/[1-9][0-9]*\/[a-zA-Z0-9._~-]+(?:\/read)?(?:\?format=json)?/g;
const testUrl = new URL('https://svr12.supla.org/direct/0/layzspa-test-invalid/read?format=json');

class ProbeError extends Error {}

export function normalizeDirectLink(input) {
  const match = typeof input === 'string' && directLinkPattern.exec(input.trim());
  if (!match || match[3] === '.' || match[3] === '..') {
    throw new ProbeError('Wklej poprawny link bezpośredni HTTPS z serwera SUPLA. Otwórz w SUPLA przykład akcji „Odczytaj”.');
  }
  const [, host, id, slug] = match;
  return new URL(`/direct/${id}/${slug}/read?format=json`, `https://${host}`);
}

async function requestRead(url, inspect, {fetcher = globalThis.fetch, timeout = 8000} = {}) {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetcher(url.href, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    return await inspect(response);
  } catch (error) {
    if (controller.signal.aborted) throw new ProbeError('SUPLA nie odpowiedziała w wyznaczonym czasie.');
    if (error instanceof ProbeError) throw error;
    throw new ProbeError('Nie udało się odczytać odpowiedzi SUPLA. Sprawdź połączenie z internetem i spróbuj ponownie.');
  } finally {
    clearTimeout(deadline);
  }
}

export function formatChannelState(state) {
  return JSON.stringify(state, null, 2).replace(privateLinkPattern, '[ukryty link SUPLA]');
}

export async function readChannel(input, options) {
  return requestRead(normalizeDirectLink(input), async response => {
    if (response.status === 401 || response.status === 403 || response.status === 404 || response.status === 410) {
      throw new ProbeError('SUPLA nie udostępniła odczytu. Sprawdź, czy link jest aktywny i pozwala odczytać kanał.');
    }
    if (response.status === 405) {
      throw new ProbeError('Ten link nie pozwala na odczyt metodą GET. Sprawdź ustawienia linku w SUPLA.');
    }
    if (!response.ok) throw new ProbeError('SUPLA nie zwróciła stanu kanału. Spróbuj ponownie później.');
    let state;
    try { state = await response.json(); }
    catch { throw new ProbeError('SUPLA zwróciła odpowiedź w nieoczekiwanym formacie.'); }
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      throw new ProbeError('SUPLA zwróciła odpowiedź w nieoczekiwanym formacie.');
    }
    return formatChannelState(state);
  }, options);
}

export async function testConnection(options) {
  return requestRead(testUrl, response => {
    if (response.type === 'cors' && response.status >= 400 && response.status < 500) {
      return 'Przeglądarka odczytała odpowiedź SUPLA dla fikcyjnego adresu. Odczyt rzeczywistego kanału wymaga jego linku.';
    }
    throw new ProbeError('Odpowiedź testowa nie potwierdziła dostępu do odczytu SUPLA z tej strony.');
  }, options);
}

function initializeProbe() {
  const form = document.querySelector('#read-form');
  const linkField = document.querySelector('#direct-link');
  const readButton = document.querySelector('#read-button');
  const testButton = document.querySelector('#check-connection');
  const status = document.querySelector('#status');
  const result = document.querySelector('#read-result');
  const stateOutput = document.querySelector('#channel-state');

  async function showResult(operation, isChannel) {
    result.hidden = true;
    stateOutput.textContent = '';
    status.dataset.state = 'pending';
    status.textContent = 'Sprawdzam odpowiedź SUPLA…';
    readButton.disabled = testButton.disabled = true;
    try {
      const answer = await operation();
      if (isChannel) {
        stateOutput.textContent = answer;
        result.hidden = false;
      }
      status.dataset.state = 'success';
      status.textContent = isChannel ? 'SUPLA zwróciła stan kanału.' : answer;
    } catch (error) {
      status.dataset.state = 'error';
      status.textContent = error instanceof ProbeError ? error.message : 'Nie udało się wykonać odczytu SUPLA.';
    } finally {
      readButton.disabled = testButton.disabled = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (readButton.disabled) return;
    const link = linkField.value;
    linkField.value = '';
    showResult(() => readChannel(link), true);
  });
  testButton.addEventListener('click', () => showResult(testConnection, false));
  window.addEventListener('pagehide', () => { linkField.value = ''; });
}

if (typeof document !== 'undefined') initializeProbe();

import { KEEPALIVE_MS, iniciarKeepAlive, urlKeepAlive } from './keepalive';

describe('keepalive', () => {
  it('en Render usa la URL pública del servicio + /health', () => {
    expect(urlKeepAlive({ RENDER_EXTERNAL_URL: 'https://salycanela-api.onrender.com/' })).toBe('https://salycanela-api.onrender.com/health');
  });
  it('KEEPALIVE_URL manda; KEEPALIVE=false, pruebas o fuera de Render → apagado', () => {
    expect(urlKeepAlive({ KEEPALIVE_URL: 'https://x.test/health', RENDER_EXTERNAL_URL: 'https://y' })).toBe('https://x.test/health');
    expect(urlKeepAlive({ KEEPALIVE: 'false', RENDER_EXTERNAL_URL: 'https://y' })).toBeNull();
    expect(urlKeepAlive({ NODE_ENV: 'test', RENDER_EXTERNAL_URL: 'https://y' })).toBeNull();
    expect(urlKeepAlive({})).toBeNull();
  });
  it('llama a /health cada 10 min (menos que los 15 min en que Render duerme el servicio)', () => {
    jest.useFakeTimers();
    const f = jest.fn().mockResolvedValue({ ok: true });
    const t = iniciarKeepAlive({ RENDER_EXTERNAL_URL: 'https://api.test' }, f as unknown as typeof fetch);
    expect(KEEPALIVE_MS).toBeLessThan(15 * 60_000);
    jest.advanceTimersByTime(KEEPALIVE_MS * 2);
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[0][0]).toBe('https://api.test/health');
    clearInterval(t!);
    jest.useRealTimers();
  });
});

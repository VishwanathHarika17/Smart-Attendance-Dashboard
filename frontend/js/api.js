const Api = (() => {
  async function request(url, options = {}) {
    const config = {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    };

    if (options.body !== undefined) {
      config.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }

    const response = await fetch(url, config);
    const contentType = response.headers.get('content-type') || '';

    let data = null;
    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      data = await response.text();
    }

    if (!response.ok) {
      const message =
        data && typeof data === 'object' && data.message
          ? data.message
          : `Request failed (${response.status})`;
      const error = new Error(message);
      error.status = response.status;
      error.data = data;

      if (response.status === 401 && !window.location.pathname.endsWith('/index.html') && window.location.pathname !== '/') {
        window.location.href = '/index.html';
      }
      throw error;
    }

    return data;
  }

  return {
    get: (url) => request(url, { method: 'GET' }),
    post: (url, body) => request(url, { method: 'POST', body }),
    put: (url, body) => request(url, { method: 'PUT', body }),
    patch: (url, body) => request(url, { method: 'PATCH', body }),
    del: (url) => request(url, { method: 'DELETE' }),
  };
})();

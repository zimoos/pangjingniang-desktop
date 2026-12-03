if (window.__TAURI__) {
  const {invoke} = window.__TAURI__.core;
  const {listen} = window.__TAURI__.event;
  const call = (method, params = {}) => invoke('request',{method, params}).catch(error => {throw Error(String(error));});
  let interactive = true;
  window.whale = Object.freeze({
    request:call,
    preferences: async () => ({autoMic:false}),
    modelSettings: () => invoke('open_model_settings'),
    panel: () => invoke('open_panel'),
    drag: ({dx,dy}) => invoke('drag_pet',{dx,dy}),
    microphone: async () => true, // getUserMedia requests the OS/WebView grant on user action.
    onEvent: callback => listen('backend-event', event => callback(event.payload)),
    onFocus: callback => listen('focus-input',callback),
    mouse: value => {
      if (interactive === value) return;
      interactive = value;
      invoke('pet_interactive',{interactive:value}).catch(() => { interactive = !value; });
    },
    pointerWhenIgnored: () => interactive ? null : invoke('pet_pointer'),
  });
}

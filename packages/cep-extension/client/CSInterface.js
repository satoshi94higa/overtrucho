/* Clean-room lightweight CSInterface wrapper for Overtrucho CEP */
(function (global) {
  "use strict";

  var SystemPath = {
    USER_DATA: "userData",
    COMMON_FILES: "commonFiles",
    MY_DOCUMENTS: "myDocuments",
    APPLICATION: "application",
    EXTENSION: "extension",
    HOST_APPLICATION: "hostApplication"
  };

  function CSInterface() {}

  CSInterface.prototype.evalScript = function (script, callback) {
    if (global.__adobe_cep__ && typeof global.__adobe_cep__.evalScript === "function") {
      global.__adobe_cep__.evalScript(script, callback || function () {});
    } else if (typeof callback === "function") {
      callback("EvalScript error: __adobe_cep__ unavailable");
    }
  };

  CSInterface.prototype.getHostEnvironment = function () {
    if (global.__adobe_cep__ && typeof global.__adobe_cep__.getHostEnvironment === "function") {
      var raw = global.__adobe_cep__.getHostEnvironment();
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    }
    return null;
  };

  CSInterface.prototype.getSystemPath = function (pathType) {
    if (global.__adobe_cep__ && typeof global.__adobe_cep__.getSystemPath === "function") {
      var p = decodeURI(global.__adobe_cep__.getSystemPath(pathType));
      if (p.indexOf("file://") === 0) {
        p = p.slice(7);
      }
      if (/^\/[A-Za-z]:/.test(p)) {
        p = p.slice(1);
      }
      return p;
    }
    return "";
  };

  CSInterface.prototype.addEventListener = function (type, listener, obj) {
    if (global.__adobe_cep__ && typeof global.__adobe_cep__.addEventListener === "function") {
      global.__adobe_cep__.addEventListener(type, listener, obj);
    }
  };

  global.SystemPath = SystemPath;
  global.CSInterface = CSInterface;
})(window);

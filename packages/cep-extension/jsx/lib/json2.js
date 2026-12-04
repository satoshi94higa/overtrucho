/* Strict ES3 JSON serializer/parser for ExtendScript (OvertruchoJSON) */
if (typeof OvertruchoJSON === "undefined") {
  var OvertruchoJSON = (function () {
    var escapable = /[\\\"\x00-\x1f\x7f-\x9f\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;
    var meta = {
      "\b": "\\b",
      "\t": "\\t",
      "\n": "\\n",
      "\f": "\\f",
      "\r": "\\r",
      "\"": "\\\"",
      "\\": "\\\\"
    };

    function quote(str) {
      escapable.lastIndex = 0;
      if (!escapable.test(str)) {
        return "\"" + str + "\"";
      }
      return "\"" + str.replace(escapable, function (a) {
        var c = meta[a];
        if (typeof c === "string") {
          return c;
        }
        return "\\u" + ("0000" + a.charCodeAt(0).toString(16)).slice(-4);
      }) + "\"";
    }

    function isArray(v) {
      return Object.prototype.toString.call(v) === "[object Array]";
    }

    function str(value) {
      var i, k, v, partial;
      var type = typeof value;

      if (value === null) {
        return "null";
      }
      if (type === "string") {
        return quote(value);
      }
      if (type === "number") {
        return isFinite(value) ? String(value) : "null";
      }
      if (type === "boolean") {
        return value ? "true" : "false";
      }
      if (type !== "object") {
        return "null";
      }

      if (isArray(value)) {
        partial = [];
        for (i = 0; i < value.length; i += 1) {
          partial.push(str(value[i]));
        }
        return "[" + partial.join(",") + "]";
      }

      partial = [];
      for (k in value) {
        if (Object.prototype.hasOwnProperty.call(value, k)) {
          if (typeof value[k] !== "undefined" && typeof value[k] !== "function") {
            v = str(value[k]);
            partial.push(quote(String(k)) + ":" + v);
          }
        }
      }
      return "{" + partial.join(",") + "}";
    }

    function parse(text) {
      var cx = /[\u0000\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;
      var j = String(text);
      cx.lastIndex = 0;
      if (cx.test(j)) {
        j = j.replace(cx, function (a) {
          return "\\u" + ("0000" + a.charCodeAt(0).toString(16)).slice(-4);
        });
      }
      if (/^[\],:{}\s]*$/.test(
        j.replace(/\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g, "@")
         .replace(/"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?/g, "]")
         .replace(/(?:^|:|,)(?:\s*\[)+/g, "")
      )) {
        return eval("(" + j + ")");
      }
      throw new SyntaxError("OvertruchoJSON.parse: JSON inv\u00e1lido");
    }

    return {
      stringify: function (value) {
        return str(value);
      },
      parse: parse
    };
  })();
}

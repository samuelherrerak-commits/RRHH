/* ==========================================================
   Lector de .xlsx sin librerías: abre el zip con DecompressionStream
   y lee las hojas pedidas como filas { encabezado: valor }.
   Funciona en el navegador y en Node 18+.
   ========================================================== */
(function (raiz) {
  'use strict';

  var ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function xmlTexto(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, function (m, e) {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENTIDADES[e] != null ? ENTIDADES[e] : m;
    });
  }
  function atributo(etiqueta, nombre) {
    var r = new RegExp('\\s' + nombre + '="([^"]*)"').exec(etiqueta);
    return r ? xmlTexto(r[1]) : null;
  }

  async function inflar(bytes) {
    var flujo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  }

  /** Índice del zip: { nombre: () => Promise<texto> } */
  function abrirZip(buf) {
    var u = new Uint8Array(buf), v = new DataView(buf), fin = -1;
    for (var i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    }
    if (fin < 0) throw new Error('El archivo no es un Excel (.xlsx) válido.');
    var total = v.getUint16(fin + 10, true), p = v.getUint32(fin + 16, true), archivos = {};
    var dec = new TextDecoder('utf-8');
    for (var n = 0; n < total; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Excel dañado.');
      var metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true);
      var largoNombre = v.getUint16(p + 28, true), largoExtra = v.getUint16(p + 30, true), largoCom = v.getUint16(p + 32, true);
      var local = v.getUint32(p + 42, true);
      var nombre = dec.decode(u.subarray(p + 46, p + 46 + largoNombre));
      archivos[nombre] = (function (metodo, tam, local) {
        return async function () {
          var ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
          var datos = u.subarray(ini, ini + tam);
          return dec.decode(metodo === 0 ? datos : await inflar(datos));
        };
      })(metodo, tam, local);
      p += 46 + largoNombre + largoExtra + largoCom;
    }
    return archivos;
  }

  function columna(ref) {
    var letras = /^[A-Z]+/.exec(ref)[0], n = 0;
    for (var i = 0; i < letras.length; i++) n = n * 26 + letras.charCodeAt(i) - 64;
    return n - 1;
  }

  var FORMATOS_FECHA = { 14: 1, 15: 1, 16: 1, 17: 1, 18: 0, 19: 0, 20: 0, 21: 0, 22: 1, 45: 0, 46: 0, 47: 0 };
  function serialAFecha(n) {
    var d = new Date(Math.round((n - 25569) * 86400000));
    return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
  }

  /**
   * Lee un .xlsx. buf: ArrayBuffer. hojas: nombres a leer (omitido = todas).
   * Devuelve { nombresHojas: [...], hojas: { NOMBRE: [ {col: valor} ] }, crudas: { NOMBRE: [ [valor, ...] ] } }.
   */
  async function leerExcel(buf, hojas) {
    var zip = abrirZip(buf);
    var leer = function (n) { return zip[n] ? zip[n]() : Promise.resolve(''); };
    var libro = await leer('xl/workbook.xml'), rels = await leer('xl/_rels/workbook.xml.rels');
    var destinos = {};
    (rels.match(/<Relationship\b[^>]*>/g) || []).forEach(function (t) { destinos[atributo(t, 'Id')] = atributo(t, 'Target'); });
    var lista = (libro.match(/<sheet\b[^>]*>/g) || []).map(function (t) {
      var destino = destinos[atributo(t, 'r:id')] || '';
      destino = destino.charAt(0) === '/' ? destino.slice(1) : 'xl/' + destino.replace(/^\.\//, '');
      return { nombre: atributo(t, 'name'), ruta: destino };
    });

    var compartidas = [];
    var ss = await leer('xl/sharedStrings.xml');
    (ss.match(/<si>[\s\S]*?<\/si>|<si\/>/g) || []).forEach(function (si) {
      var partes = si.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) || [];
      compartidas.push(partes.map(function (x) { return xmlTexto(x.replace(/^<t[^>]*>|<\/t>$/g, '')); }).join(''));
    });

    var estilosFecha = [];
    var st = await leer('xl/styles.xml');
    var propios = {};
    (st.match(/<numFmt\b[^>]*>/g) || []).forEach(function (t) {
      var cod = String(atributo(t, 'formatCode') || '').replace(/"[^"]*"|\[[^\]]*\]/g, '');
      propios[atributo(t, 'numFmtId')] = /[dy]/i.test(cod) || /m.*[dy]|[dy].*m/i.test(cod);
    });
    var xfs = /<cellXfs[\s\S]*?<\/cellXfs>/.exec(st);
    ((xfs && xfs[0].match(/<xf\b[^>]*>/g)) || []).forEach(function (t) {
      var id = atributo(t, 'numFmtId');
      estilosFecha.push(FORMATOS_FECHA[id] != null || !!propios[id]);
    });

    var salida = { nombresHojas: lista.map(function (x) { return x.nombre; }), hojas: {}, crudas: {} };
    for (var h = 0; h < lista.length; h++) {
      if (hojas && hojas.indexOf(lista[h].nombre) === -1) continue;
      var xml = await leer(lista[h].ruta), filas = [];
      (xml.match(/<row\b[^>]*>[\s\S]*?<\/row>|<row\b[^>]*\/>/g) || []).forEach(function (fila) {
        var celdas = [];
        (fila.match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []).forEach(function (c) {
          var ab = /^<c\b[^>]*>/.exec(c)[0], ref = atributo(ab, 'r'), tipo = atributo(ab, 't'), s = atributo(ab, 's');
          var vm = /<v>([\s\S]*?)<\/v>/.exec(c), valor = null;
          if (tipo === 'inlineStr') {
            valor = ((c.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) || []).map(function (x) { return xmlTexto(x.replace(/^<t[^>]*>|<\/t>$/g, '')); }).join('');
          } else if (vm) {
            var crudo = xmlTexto(vm[1]);
            if (tipo === 's') valor = compartidas[+crudo];
            else if (tipo === 'str' || tipo === 'e') valor = crudo;
            else if (tipo === 'b') valor = crudo === '1';
            else {
              valor = Number(crudo);
              if (s != null && estilosFecha[+s]) valor = serialAFecha(valor);
            }
          }
          if (ref) celdas[columna(ref)] = valor;
        });
        filas.push(celdas);
      });
      salida.crudas[lista[h].nombre] = filas;   // filas tal cual (para hojas con el encabezado más abajo)
      var cab = (filas[0] || []).map(function (x) { return x == null ? '' : String(x).trim(); });
      salida.hojas[lista[h].nombre] = filas.slice(1).filter(function (f) {
        return f.some(function (x) { return x !== null && x !== undefined && x !== ''; });
      }).map(function (f) {
        var o = {}; cab.forEach(function (k, j) { if (k) o[k] = f[j] == null ? '' : f[j]; }); return o;
      });
    }
    return salida;
  }

  var api = { leerExcel: leerExcel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.LectorXlsx = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

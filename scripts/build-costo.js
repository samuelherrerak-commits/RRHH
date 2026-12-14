/* Junta core/calculo.js, core/costo.js, costo/lector-xlsx.js y costo/libro.js dentro de costo/plantilla.html
   y escribe costo/costo-laboral.html: un solo archivo, sin datos, que se abre en el navegador. */
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');

function construir() {
  const motor = ['core/calculo.js', 'core/costo.js', 'costo/lector-xlsx.js', 'costo/libro.js']
    .map((r) => '<script>\n/* ' + r + ' */\n' + leer(r).replace(/<\/script/gi, '<\\/script') + '\n</script>')
    .join('\n');
  return leer('costo/plantilla.html').replace('<!--MOTOR-->', () => motor);
}

if (require.main === module) {
  fs.writeFileSync(path.join(raiz, 'costo/costo-laboral.html'), construir());
  console.log('costo/costo-laboral.html actualizado');
}
module.exports = { construir };

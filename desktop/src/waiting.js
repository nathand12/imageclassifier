document.getElementById('url').textContent = new URLSearchParams(location.search).get('url')

document.getElementById('minimize').onclick = () => window.birdWindow.minimize()
document.getElementById('maximize').onclick = () => window.birdWindow.toggleMaximize()
document.getElementById('close').onclick = () => window.birdWindow.close()

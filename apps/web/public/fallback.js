setTimeout(function () {
  if (document.documentElement.classList.contains('is-loading')) {
    document.documentElement.classList.remove('is-loading')
    document.documentElement.classList.add('is-ready')
  }
}, 2500)


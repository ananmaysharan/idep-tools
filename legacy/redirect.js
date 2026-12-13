export default {
  fetch(request) {
    const destination = new URL("https://tools.idep.workers.dev/");
    destination.search = new URL(request.url).search;
    return Response.redirect(destination, 302);
  },
};

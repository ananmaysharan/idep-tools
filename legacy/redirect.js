export default {
  fetch(request) {
    const destination = new URL("https://idep.ananmay01.workers.dev/tools/stickers/");
    destination.search = new URL(request.url).search;
    return Response.redirect(destination, 302);
  },
};

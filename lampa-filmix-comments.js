// Lampa · Комментарии Filmix · 1.0.0
(function () {
    'use strict';

    var Lampa = window.Lampa;
    var $ = window.jQuery || window.$;
    var title = 'Комментарии Filmix';
    var origin = 'https://filmix.gg';
    var buttonClass = 'lampa-filmix-comments-button';
    var storageKey = 'lampa_filmix_comment_links';
    var pages = [];
    var searchUnavailableUntil = 0;

    if (!Lampa || !$ || window.lampaFilmixCommentsLoaded) return;
    window.lampaFilmixCommentsLoaded = true;

    function nodeOf(value) {
        return value && (value.nodeType === 1 ? value : value[0]);
    }

    function element(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function clean(text) {
        return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
    }

    function normalized(text) {
        return clean(text).toLowerCase().replace(/ё/g, 'е')
            .replace(/[\s\-–—_.,:;!?«»"'’/\\()[\]{}]+/g, ' ').trim();
    }

    function yearOf(value) {
        var match = String(value || '').match(/^((?:19|20)\d{2}|18\d{2})(?:\b|$)/);
        return match ? Number(match[1]) : 0;
    }

    function filmixPage(value) {
        var url = clean(value).replace(/^https?:\/\/(?:www\.)?filmix\.(?:gg|my)(?=\/)/i, '');
        var match = url.match(/^(\/(film|seria)\/(?:[a-z0-9_-]+\/){1,2}(\d+))(?:-[^/\s?#]+\.html|\/commentary(?:\/page\/([1-9]\d{0,4})\/?)?\/?)(?:[?#].*)?$/i);
        if (!match) return null;

        var base = origin + match[1] + '/commentary';
        var number = Number(match[4]) || 1;
        return {id: match[3], kind: match[2].toLowerCase(), number: number, base: base,
            url: number === 1 ? base : base + '/page/' + number + '/'};
    }

    function filmInfo(card, object) {
        var label = clean(card.title || card.name || card.original_title || card.original_name);
        if (!label) return null;

        var method = object.method || card.media_type;
        var isSeries = method === 'tv' || (method !== 'movie' && (card.first_air_date ||
            card.number_of_seasons || (card.name && !card.title)));
        var original = clean(card.original_title || card.original_name || card.orig_title || card.titleorg);
        var year = yearOf(card.first_air_date || card.release_date || card.year);
        var source = String(card.source || object.source || 'tmdb');
        var ownUrl = source === 'filmix' && (card.link || card.full_link || card.url || object.url);
        var known = filmixPage(card.filmix_url || card.filmix_link || ownUrl);
        var kind = known ? known.kind : isSeries ? 'seria' : 'film';
        return {
            title: label,
            original: original,
            year: year,
            kind: kind,
            key: [source, kind, card.id || object.id || normalized(label) + '/' + year].join('/'),
            known: known
        };
    }

    function links() {
        var saved = Lampa.Storage.get(storageKey, []);
        return Array.isArray(saved) ? saved : [];
    }

    function savedPage(info) {
        var saved = links();
        for (var i = 0; i < saved.length; i++) {
            if (saved[i] && saved[i].key === info.key) return filmixPage(saved[i].url);
        }
        return null;
    }

    function remember(info, page) {
        var existing = links();
        if (existing[0] && existing[0].key === info.key && existing[0].url === page.base) return;
        var saved = existing.filter(function (entry) { return entry && entry.key !== info.key; });
        saved.unshift({key: info.key, url: page.base});
        Lampa.Storage.set(storageKey, saved.slice(0, 200));
    }

    function parseHtml(html) {
        // Templates keep Filmix documents inert. Only plain text is rendered in Lampa.
        var template = document.createElement('template');
        if (template.content) {
            template.innerHTML = html;
            return template.content;
        }
        return new DOMParser().parseFromString(html, 'text/html');
    }

    function textAt(parent, selector) {
        var node = parent.querySelector(selector);
        return node ? clean(node.textContent) : '';
    }

    function commentText(node) {
        Array.prototype.forEach.call(node.querySelectorAll('script, style, button, .reply-author'), function (part) {
            part.parentNode.removeChild(part);
        });
        Array.prototype.forEach.call(node.querySelectorAll('br, p, blockquote, li'), function (part) {
            part.parentNode.insertBefore(document.createTextNode('\n'), part.nextSibling);
        });
        return node.textContent.replace(/[\t\r ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    function readPage(html, requested) {
        var doc = parseHtml(html);
        var canonical = doc.querySelector('link[rel="canonical"]');
        var page = canonical && filmixPage(canonical.getAttribute('href'));
        if (!page || page.id !== requested.id || page.kind !== requested.kind) return null;
        var list = doc.querySelector('#dle-comments-list');
        if (!list && !doc.querySelector('article.fullstory[data-id="' + requested.id + '"]')) return null;

        function adjacent(selector, direction) {
            var link = doc.querySelector(selector);
            var found = link && filmixPage(link.getAttribute('href'));
            return found && found.id === requested.id && found.number === requested.number + direction ? found : null;
        }

        var comments = [];
        if (list) Array.prototype.forEach.call(list.querySelectorAll('.comment[data-id]'), function (comment) {
            var body = comment.querySelector('.comment-text');
            if (!body) return;
            var text = commentText(body);
            if (!text) return;
            var author = comment.querySelector('.comment-name');
            var reply = author && author.querySelector('.reply-author');
            if (reply) reply.parentNode.removeChild(reply);
            comments.push({
                author: author && clean(author.textContent) || 'Гость',
                meta: [textAt(comment, '.comment-date'), textAt(comment, '.comment-rating .like'),
                    textAt(comment, '.comment-rating .dislike')].filter(Boolean).join('  ·  '),
                text: text
            });
        });
        return {
            ref: page,
            number: requested.number,
            count: textAt(doc, 'h1.title-page .count'),
            comments: comments,
            previous: adjacent('a.prev.nav-comm', -1),
            next: adjacent('a.next.nav-comm', 1)
        };
    }

    function getPage(ref, done) {
        for (var i = 0; i < pages.length; i++) {
            if (pages[i].url === ref.url && pages[i].expires > Date.now()) {
                done(pages[i].page);
                return;
            }
        }

        var request = new XMLHttpRequest();
        request.open('GET', ref.url, true);
        request.timeout = 8000;
        request.onload = function () {
            var page = request.status === 200 && readPage(request.responseText, ref);
            if (page) {
                pages.unshift({url: ref.url, expires: Date.now() + 180000, page: page});
                if (pages.length > 12) pages.pop();
            }
            done(page || null);
        };
        request.onerror = request.ontimeout = function () { done(null); };
        request.send();
        return function () { request.abort(); };
    }

    function matchingPosts(info, posts) {
        var names = [normalized(info.title), normalized(info.original)].filter(Boolean);
        var matches = [];
        posts.forEach(function (post) {
            if (!post) return;
            var ref = filmixPage(post.link);
            var year = yearOf(post.year);
            if (!ref || ref.kind !== info.kind || matches.some(function (item) { return item.ref.id === ref.id; })) return;
            if (names.indexOf(normalized(post.title)) === -1 && names.indexOf(normalized(post.original_name)) === -1) return;
            if (year && info.year && Math.abs(year - info.year) > 1) return;
            matches.push({ref: ref, title: clean(post.title) || info.title, year: year});
        });
        return matches;
    }

    function search(info, done) {
        if (searchUnavailableUntil > Date.now() || !Lampa.Reguest) return done(null);

        var stop = false;
        var network = new Lampa.Reguest();
        var query = info.title;
        var matches = [];

        function failed() {
            if (stop) return;
            searchUnavailableUntil = Date.now() + 60000;
            done(matches.length ? matches : null);
        }

        function request() {
            network.timeout(6500);
            network.native(origin + '/api/v2/suggestions?search_word=' + encodeURIComponent(query), function (data) {
                if (stop) return;
                if (!data || !Array.isArray(data.posts)) return failed();

                matches = matches.concat(matchingPosts(info, data.posts).filter(function (match) {
                    return !matches.some(function (previous) { return previous.ref.id === match.ref.id; });
                }));
                var exact = info.year && matches.some(function (match) { return match.year === info.year; });
                if (!exact && query === info.title && info.original && normalized(info.original) !== normalized(query)) {
                    query = info.original;
                    request();
                } else done(matches);
            }, failed, false, {headers: {'X-Requested-With': 'XMLHttpRequest'}});
        }

        if (typeof network.native !== 'function') return done(null);
        request();
        return function () { stop = true; network.clear(); };
    }

    function controller() {
        var enabled = Lampa.Controller.enabled();
        return enabled && enabled.name || 'content';
    }

    function current(session) {
        var modal = Lampa.Modal.render && nodeOf(Lampa.Modal.render());
        return !session.closed && (modal || document.documentElement).contains(session.panel) &&
            (!session.card.activity || Lampa.Activity.active() === session.card.activity);
    }

    function panel(message) {
        var node = element('div', 'lampa-filmix-panel');
        if (message) node.appendChild(element('div', 'lampa-filmix-note', message));
        return node;
    }

    function row(parent, label, body, action) {
        var node = element('div', 'lampa-filmix-row selector');
        node.setAttribute('role', 'button');
        node.appendChild(element('div', 'lampa-filmix-row-title', label));
        if (body) node.appendChild(element('div', 'lampa-filmix-preview', body));
        $(node).on('hover:enter', action);
        parent.appendChild(node);
        return node;
    }

    function update(session, next) {
        if (!current(session)) return;
        session.panel = next;
        Lampa.Modal.update($(next));
    }

    function close(session) {
        if (session.closed) return;
        var visible = current(session);
        session.closed = true;
        if (session.stop) session.stop();
        if (visible) {
            Lampa.Modal.close();
            Lampa.Controller.toggle(session.card.controller);
        }
    }

    function openFilmix(url) {
        if (Lampa.Platform && Lampa.Platform.is('android') && Lampa.Android && Lampa.Android.openBrowser) {
            Lampa.Android.openBrowser(url);
        } else window.open(url, '_blank', 'noopener,noreferrer');
    }

    function changeLink(session) {
        var card = session.card;
        close(session);
        Lampa.Input.edit({title: 'Ссылка на фильм или сериал в Filmix', value: '', free: true, nosave: true}, function (input) {
            if (card.activity && Lampa.Activity.active() !== card.activity) return;
            Lampa.Controller.toggle(card.controller);
            if (!clean(input)) return;

            var ref = filmixPage(input);
            if (!ref || ref.kind !== card.info.kind) {
                Lampa.Noty.show('Вставь адрес страницы нужного фильма или сериала на Filmix');
                return;
            }
            open(card, filmixPage(ref.base));
        });
    }

    function showChoices(session, matches) {
        var info = session.card.info;
        var found = matches && matches.length;
        var message = found ? 'Выбери нужную страницу Filmix' : matches ?
            'Совпадение не найдено. Можно привязать страницу Filmix по ссылке.' :
            'Поиск Filmix недоступен на этом устройстве. Вставь ссылку на страницу фильма или сериала один раз.';
        var next = panel(message);
        if (found) matches.forEach(function (match) {
            row(next, match.title + (match.year ? ' · ' + match.year : ''), '', function () { load(session, match.ref); });
        });
        row(next, 'Вставить ссылку Filmix', '', function () { changeLink(session); });
        row(next, 'Найти на сайте Filmix', '', function () {
            openFilmix(origin + '/search/' + encodeURIComponent(info.title));
        });
        update(session, next);
    }

    function showReader(session, page, comment, index) {
        var next = panel();
        next.appendChild(element('div', 'lampa-filmix-row-title', comment.author));
        if (comment.meta) next.appendChild(element('div', 'lampa-filmix-meta', comment.meta));
        next.appendChild(element('div', 'lampa-filmix-text', comment.text));
        session.reader = function () { showPage(session, page, index); };
        update(session, next);
    }

    function showPage(session, page, selectedIndex) {
        session.reader = null;
        var subtitle = (page.count ? 'Всего ' + page.count + ' · ' : '') + 'Страница ' + page.number;
        var next = panel(page.comments.length ? subtitle : 'На Filmix пока нет комментариев к этой карточке');
        if (page.previous) row(next, 'Предыдущая страница', '', function () { load(session, page.previous); });

        var selected = null;
        page.comments.forEach(function (comment, index) {
            var preview = clean(comment.text);
            if (preview.length > 220) preview = preview.slice(0, 220).trim() + '…';
            var label = comment.author + (comment.meta ? '  ·  ' + comment.meta : '');
            var entry = row(next, label, preview, function () { showReader(session, page, comment, index); });
            if (index === selectedIndex) selected = entry;
        });

        if (page.next) row(next, 'Следующая страница', '', function () { load(session, page.next); });
        row(next, 'Открыть на сайте Filmix', '', function () { openFilmix(page.ref.url); });
        row(next, 'Указать другую ссылку', '', function () { changeLink(session); });
        update(session, next);
        if (selected && current(session)) Lampa.Controller.collectionFocus(selected, $(next));
    }

    function load(session, ref) {
        if (session.stop) session.stop();
        update(session, panel('Загружаю комментарии…'));
        session.stop = getPage(ref, function (page) {
            if (!current(session)) return;
            if (page) {
                remember(session.card.info, page.ref);
                session.page = page;
                return showPage(session, page);
            }
            var next = panel('Filmix не отдал комментарии. Попробуй ещё раз или проверь ссылку.');
            row(next, 'Повторить', '', function () { load(session, ref); });
            if (session.page) row(next, 'Вернуться к комментариям', '', function () { showPage(session, session.page); });
            row(next, 'Указать другую ссылку', '', function () { changeLink(session); });
            update(session, next);
        });
    }

    function open(card, ref) {
        var session = {card: card, panel: panel('Ищу страницу на Filmix…')};
        Lampa.Modal.open({
            title: title,
            html: $(session.panel),
            size: 'large',
            onBack: function () { if (session.reader) session.reader(); else close(session); }
        });
        if (Lampa.Modal.title) Lampa.Modal.title(title + ' · ' + card.info.title);

        ref = ref || savedPage(card.info) || card.info.known;
        if (ref) return load(session, ref);

        var stopSearch = search(card.info, function (matches) {
            if (!current(session)) return;
            var exact = matches && matches.filter(function (match) { return match.year && match.year === card.info.year; });
            if (exact && exact.length === 1) load(session, exact[0].ref);
            else showChoices(session, exact && exact.length ? exact : matches);
        });
        if (!session.stop) session.stop = stopSearch;
    }

    function attach(event) {
        if (event.type !== 'complite' && event.type !== 'complete') return;
        var object = event.object || {};
        var card = event.data && event.data.movie || object.card;
        var activity = object.activity;
        var root = nodeOf(event.body) || (activity && activity.render && nodeOf(activity.render(true)));
        var buttons = root && root.querySelector('.full-start-new__buttons, .full-start__buttons');
        if (!card || !buttons || buttons.querySelector('.' + buttonClass)) return;
        var info = filmInfo(card, object);
        if (!info) return;

        var button = element('div', 'full-start__button selector ' + buttonClass);
        button.setAttribute('role', 'button');
        button.setAttribute('aria-label', title);
        button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 15a3 3 0 0 1-3 3h-6l-5 3v-3a3 3 0 0 1-2-3V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3zM8 9h8m-8 4h6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        button.appendChild(element('span', '', title));
        $(button).on('hover:enter', function () {
            var backTo = controller();
            if (backTo !== 'modal') open({info: info, activity: Lampa.Activity.active(), controller: backTo});
        });
        buttons.appendChild(button);
    }

    function start() {
        if (!Lampa.Modal || !Lampa.Modal.update || !Lampa.Input || !Lampa.Controller || !Lampa.Storage) return;
        var style = element('style', '', [
            '.lampa-filmix-panel{padding:.2em .15em;overflow-wrap:break-word;word-wrap:break-word}',
            '.lampa-filmix-note,.lampa-filmix-meta{opacity:.7;font-size:.88em;margin:0 0 .8em}',
            '.lampa-filmix-row{padding:.75em .9em;margin:0 0 .55em;background:rgba(255,255,255,.08);border-radius:.4em}',
            '.lampa-filmix-row.focus{background:rgba(255,255,255,.18);box-shadow:inset 0 0 0 2px rgba(255,255,255,.8)}',
            '.lampa-filmix-row-title{font-weight:600}',
            '.lampa-filmix-preview{line-height:1.38;margin-top:.32em;opacity:.88}',
            '.lampa-filmix-text{white-space:pre-wrap;line-height:1.5;margin:.65em 0 .8em}'
        ].join(''));
        document.head.appendChild(style);
        Lampa.Listener.follow('full', attach);
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (event) { if (event.type === 'ready') start(); });
}());

"""Offline integration tests. The real SDK talks only to a loopback HTTP server."""

import unittest
from dataclasses import replace

from aiohttp import web
from aiohttp.test_utils import TestServer
from hindsight_client import Hindsight

from .demo import QUESTION, REVIEW
from .memory import recall_reviews, retain_review


class MemoryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.responses = []
        self.requests = []

        async def respond(request):
            self.requests.append((request.path, await request.json()))
            return web.json_response(self.responses.pop(0))

        app = web.Application()
        app.router.add_post("/{path:.*}", respond)
        server = TestServer(app, host="127.0.0.1")
        await server.start_server()
        self.addAsyncCleanup(server.close)
        self.client = Hindsight(base_url=str(server.make_url("/")), timeout=5)
        self.addAsyncCleanup(self.client.aclose)
        self.bank = "mb-test-p001"
        self.url = f"/v1/default/banks/{self.bank}/memories"

    async def test_retain_includes_review_version_and_sources(self):
        self.responses.append({"success": True, "bank_id": self.bank, "items_count": 1, "async": False})
        self.assertTrue(await retain_review(self.client, self.bank, REVIEW))
        path, body = self.requests[0]
        self.assertEqual(path, self.url)
        item = body["items"][0]
        self.assertEqual(item["document_id"], "R-01-v1")
        self.assertEqual(item["metadata"]["source_ids"], "C-05,D-06")
        self.assertEqual(item["content"], REVIEW.note)

    async def test_no_hit_means_no_saved_note_is_shown(self):
        self.responses.append({"results": []})
        self.assertEqual(await recall_reviews(self.client, self.bank, QUESTION, [REVIEW]), [])
        path, body = self.requests[0]
        self.assertEqual(path, self.url + "/recall")
        self.assertEqual(body["query"], QUESTION)
        self.assertNotIn(REVIEW.note, str(body))

    async def test_ignore_stale_unlinked_and_duplicate_facts(self):
        current = replace(REVIEW, version=2, note="Updated synthetic task.")
        ids = ["R-01-v1", None, "R-02-v1", "R-01-v2", "R-01-v2"]
        self.responses.append({"results": [
            {"id": str(i), "text": "Extracted fact", "document_id": doc}
            for i, doc in enumerate(ids)
        ]})
        matches = await recall_reviews(self.client, self.bank, QUESTION, [current])
        self.assertEqual(matches, [current])

    async def test_closed_review_is_excluded(self):
        self.responses.append({"results": [{"id": "1", "text": "Old task", "document_id": "R-01-v1"}]})
        self.assertEqual(await recall_reviews(self.client, self.bank, QUESTION, []), [])

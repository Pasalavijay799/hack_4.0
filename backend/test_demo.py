"""Check the CLI spending controls without using any service credentials."""

import io
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from . import demo


class DemoTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.local = Path(temp.name) / "review.json"
        self.enterContext(patch.object(demo, "LOCAL_FILE", self.local))
        self.enterContext(patch.object(demo, "load_dotenv", side_effect=AssertionError("Read cloud configuration")))
        self.enterContext(patch.object(demo, "Hindsight", side_effect=AssertionError("Created cloud client")))

    def output(self, *args):
        with redirect_stdout(io.StringIO()) as out:
            demo.main(list(args))
        return out.getvalue()

    def test_local_commands_persist_across_invocations(self):
        self.assertIn("No local review", self.output("recall"))
        self.assertIn("LOCAL PRACTICE", self.output("retain"))
        self.assertIn("signed addendum", self.output("recall", "Which hospital?"))
        self.assertIn("No local keyword match", self.output("recall", "Weather forecast?"))

    def test_live_mode_only_applies_to_one_command(self):
        with patch.object(demo, "run_cloud") as cloud:
            self.output("recall", "--live", "Which paperwork?")
            cloud.assert_awaited_once_with("recall", "Which paperwork?")
            self.assertIn("No local review", self.output("recall"))
            cloud.assert_awaited_once()

    def test_live_write_never_seeds_local_state(self):
        with patch.object(demo, "run_cloud") as cloud:
            self.output("retain", "--live")
            cloud.assert_awaited_once_with("retain", demo.QUESTION)
            self.assertFalse(self.local.exists())
